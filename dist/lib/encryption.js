"use strict";
// Copyright (c) 2022 FSys Tech Ltd.
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.Encryption = exports.CryptoInfo = void 0;
exports.md5 = md5;
// 6:22 PM 5/19/2020
// by rajib chy
const crypto = __importStar(require("node:crypto"));
const node_util_1 = require("node:util");
/** Prefix that marks a ciphertext produced by the authenticated (v2) format. */
const V2_PREFIX = 'v2.';
const GCM_ALGORITHM = 'aes-256-gcm';
const GCM_IV_LENGTH = 12;
const GCM_TAG_LENGTH = 16;
/** Fixed, public salt: the key must be reproducible from the passphrase across restarts. */
const KDF_SALT = 'cwserver.aes-256-gcm.v2';
/**
 * Computes the MD5 hash of a UTF-8 string.
 *
 * @param contents Text to hash.
 * @returns The MD5 digest as a lowercase hex string.
 */
function md5(contents) {
    return crypto
        .createHash('md5')
        .update(contents, 'utf8')
        .digest('hex');
}
class CryptoInfo {
    constructor() {
        this.oldKey = '';
        this.md5 = undefined;
        this.key = null;
        this.iv = null;
        this.aeadKey = null;
    }
}
exports.CryptoInfo = CryptoInfo;
class Encryption {
    /**
     * Encodes a UTF-8 string as hexadecimal.
     *
     * @param str Text to encode.
     * @returns The hex representation of the string's UTF-8 bytes.
     */
    static utf8ToHex(str) {
        return Buffer.from(str, 'utf8').toString('hex');
    }
    /**
     * Decodes a hexadecimal string into UTF-8 text.
     *
     * @param str Hex string to decode.
     * @returns The decoded text.
     */
    static hexToUtf8(str) {
        return Buffer.from(str, 'hex').toString('utf8');
    }
    /**
     * Computes the MD5 hash of a string; alias for md5.
     *
     * @param str Text to hash.
     * @returns The MD5 digest as a hex string.
     */
    static toMd5(str) {
        return md5(str);
    }
    /**
     * Derives all key material from a passphrase.
     *
     * - `aeadKey`: 32-byte AES-256-GCM key derived with scrypt. Used for all new encryption.
     * - `key` / `iv`: legacy AES-128-CBC material (MD5 digest bytes and the first 16 UTF-8 bytes of the
     *   passphrase, zero-padded). Kept only so ciphertexts created by older versions can still be decrypted.
     *
     * scrypt is deliberately slow (tens of milliseconds); call this once at startup, not per request.
     *
     * @param key Passphrase to derive the key material from.
     * @returns Crypto info holding the passphrase, its MD5, the legacy key/IV and the AES-256-GCM key.
     */
    static updateCryptoKeyIV(key) {
        const res = new CryptoInfo();
        res.oldKey = key;
        res.md5 = this.toMd5(key);
        res.aeadKey = this.deriveAeadKey(Buffer.from(key, 'utf8'));
        // MD5 hex digest produces a 16-byte AES-128 key.
        res.key = Buffer.from(res.md5, 'hex');
        // Preserve the legacy UTF-8 IV bytes.
        // CryptoJS accepts IVs of arbitrary length; Node requires 16 bytes.
        // Copying into a zero-filled buffer preserves the legacy behavior
        // of zero-padding short IVs and ignoring bytes beyond 16.
        res.iv = Buffer.alloc(16);
        Buffer.from(key, 'utf8').copy(res.iv, 0, 0, 16);
        return res;
    }
    /**
     * Derives a 32-byte AES-256-GCM key from secret material with scrypt.
     *
     * @param secret Passphrase bytes (or legacy key bytes when no passphrase is available).
     * @returns The derived 32-byte key.
     */
    static deriveAeadKey(secret) {
        return crypto.scryptSync(secret, KDF_SALT, 32);
    }
    /**
     * Returns the AES-256-GCM key for the crypto info, deriving and caching it on first use when the info
     * was not created by {@link updateCryptoKeyIV}. Throws if there is no secret to derive it from.
     *
     * @param inf Crypto info.
     * @returns The 32-byte AES-256-GCM key.
     */
    static getAeadKey(inf) {
        if (inf.aeadKey && Buffer.isBuffer(inf.aeadKey) && inf.aeadKey.length === 32) {
            return inf.aeadKey;
        }
        let secret;
        if (typeof inf.oldKey === 'string' && inf.oldKey.length > 0) {
            secret = Buffer.from(inf.oldKey, 'utf8');
        }
        else if (inf.key && Buffer.isBuffer(inf.key) && inf.key.length === 16) {
            secret = inf.key;
        }
        else {
            throw new Error('Invalid IV and key.');
        }
        const derived = this.deriveAeadKey(secret);
        try {
            inf.aeadKey = derived;
        }
        catch (_a) {
            // frozen/readonly crypto info: derive again next time
        }
        return derived;
    }
    /**
     * Validates the crypto info and extracts its legacy key and IV. Throws an Error if either is missing or not a
     * 16-byte Buffer.
     *
     * @param inf Crypto info containing the key and IV.
     * @returns Object with the validated key and iv buffers.
     */
    static getCryptoParams(inf) {
        if (!inf.key || !inf.iv ||
            !Buffer.isBuffer(inf.key) ||
            !Buffer.isBuffer(inf.iv) ||
            inf.key.length !== 16 ||
            inf.iv.length !== 16) {
            throw new Error('Invalid IV and key.');
        }
        return {
            key: inf.key,
            iv: inf.iv
        };
    }
    /**
     * Encrypts text with authenticated AES-256-GCM. Throws if the crypto info holds no usable secret.
     *
     * Every call uses a fresh random 12-byte IV, so encrypting the same text twice gives different output,
     * and any modification of the ciphertext is detected on decryption.
     *
     * Output format: `v2.` followed by base64 of `iv (12 bytes) | auth tag (16 bytes) | ciphertext`.
     *
     * @param plainText Text to encrypt.
     * @param inf Crypto info (see {@link updateCryptoKeyIV}).
     * @returns The `v2.`-prefixed, base64 encoded ciphertext.
     */
    static encrypt(plainText, inf) {
        const key = this.getAeadKey(inf);
        const iv = crypto.randomBytes(GCM_IV_LENGTH);
        const cipher = crypto.createCipheriv(GCM_ALGORITHM, key, iv, {
            authTagLength: GCM_TAG_LENGTH
        });
        const encrypted = Buffer.concat([
            cipher.update(plainText, 'utf8'),
            cipher.final()
        ]);
        return V2_PREFIX + Buffer.concat([
            iv, cipher.getAuthTag(), encrypted
        ]).toString('base64');
    }
    /**
     * Decrypts ciphertext into UTF-8 text. Never throws: any failure (bad key, tampered or corrupt data,
     * invalid UTF-8) yields an empty string.
     *
     * `v2.` ciphertexts are decrypted with authenticated AES-256-GCM. Anything else is treated as the
     * legacy AES-128-CBC format, which is NOT authenticated; pass `allowLegacy = false` wherever the
     * ciphertext comes from an untrusted client (cookies, URLs) so forged legacy values are rejected.
     *
     * @param encryptedText Ciphertext produced by {@link encrypt} (or a legacy base64 ciphertext).
     * @param inf Crypto info (see {@link updateCryptoKeyIV}).
     * @param allowLegacy Whether to accept the unauthenticated legacy format. Default `true`.
     * @returns The decrypted text, or an empty string on failure.
     */
    static decrypt(encryptedText, inf, allowLegacy = true) {
        if (typeof encryptedText !== 'string' || encryptedText.length === 0) {
            return '';
        }
        if (encryptedText.startsWith(V2_PREFIX)) {
            return this.decryptV2(encryptedText.slice(V2_PREFIX.length), inf);
        }
        if (!allowLegacy) {
            return '';
        }
        return this.decryptLegacy(encryptedText, inf);
    }
    /**
     * Decrypts and authenticates a v2 (AES-256-GCM) payload.
     *
     * @param payload Base64 of `iv | tag | ciphertext` (without the `v2.` prefix).
     * @param inf Crypto info.
     * @returns The decrypted text, or an empty string on failure.
     */
    static decryptV2(payload, inf) {
        try {
            const key = this.getAeadKey(inf);
            const data = Buffer.from(payload, 'base64');
            if (data.length < GCM_IV_LENGTH + GCM_TAG_LENGTH) {
                return '';
            }
            const iv = data.subarray(0, GCM_IV_LENGTH);
            const tag = data.subarray(GCM_IV_LENGTH, GCM_IV_LENGTH + GCM_TAG_LENGTH);
            const encrypted = data.subarray(GCM_IV_LENGTH + GCM_TAG_LENGTH);
            const decipher = crypto.createDecipheriv(GCM_ALGORITHM, key, iv, {
                authTagLength: GCM_TAG_LENGTH
            });
            decipher.setAuthTag(tag);
            const decrypted = Buffer.concat([
                decipher.update(encrypted),
                decipher.final()
            ]);
            return this.UTF8_DECODER.decode(decrypted);
        }
        catch (_a) {
            return '';
        }
    }
    /**
     * Decrypts a legacy base64 AES-128-CBC ciphertext (no integrity protection).
     *
     * @param encryptedText Base64 ciphertext.
     * @param inf Crypto info with the legacy key and IV.
     * @returns The decrypted text, or an empty string on failure.
     */
    static decryptLegacy(encryptedText, inf) {
        try {
            const { key, iv } = this.getCryptoParams(inf);
            const decipher = crypto.createDecipheriv(this.AES_ALGORITHM, key, iv);
            const decrypted = Buffer.concat([
                decipher.update(encryptedText, 'base64'),
                decipher.final()
            ]);
            // CryptoJS throws on malformed UTF-8; Buffer.toString()
            // replaces invalid sequences, so use a strict decoder.
            return this.UTF8_DECODER.decode(decrypted);
        }
        catch (_a) {
            return '';
        }
    }
    /**
     * Encrypts text and hex-encodes the base64 ciphertext.
     *
     * @param plainText Text to encrypt.
     * @param inf Crypto info with the key and IV.
     * @returns The hex-encoded ciphertext.
     */
    static encryptToHex(plainText, inf) {
        return this.utf8ToHex(this.encrypt(plainText, inf));
    }
    /**
     * Decrypts hex-encoded ciphertext produced by encryptToHex.
     *
     * @param encryptedText Hex-encoded ciphertext.
     * @param inf Crypto info (see {@link updateCryptoKeyIV}).
     * @param allowLegacy Whether to accept the unauthenticated legacy format (see {@link decrypt}). Default `true`.
     * @returns The decrypted text, or an empty string on failure.
     */
    static decryptFromHex(encryptedText, inf, allowLegacy = true) {
        if (typeof encryptedText !== 'string')
            return '';
        return this.decrypt(this.hexToUtf8(encryptedText), inf, allowLegacy);
    }
    /**
     * Encrypts text and URI-encodes the base64 ciphertext so it is safe in URLs.
     *
     * @param plainText Text to encrypt.
     * @param inf Crypto info with the key and IV.
     * @returns The URI-encoded ciphertext.
     */
    static encryptUri(plainText, inf) {
        return encodeURIComponent(this.encrypt(plainText, inf));
    }
    /**
     * Decodes URI-encoded ciphertext and decrypts it.
     *
     * @param encryptedText URI-encoded ciphertext.
     * @param inf Crypto info (see {@link updateCryptoKeyIV}).
     * @param allowLegacy Whether to accept the unauthenticated legacy format (see {@link decrypt}). Default `true`.
     * @returns The decrypted text, or an empty string if decoding or decryption fails.
     */
    static decryptUri(encryptedText, inf, allowLegacy = true) {
        let decoded;
        try {
            decoded = decodeURIComponent(encryptedText);
        }
        catch (_a) {
            return '';
        }
        return this.decrypt(decoded, inf, allowLegacy);
    }
}
exports.Encryption = Encryption;
Encryption.AES_ALGORITHM = 'aes-128-cbc';
Encryption.UTF8_DECODER = new node_util_1.TextDecoder('utf-8', { fatal: true });
//# sourceMappingURL=encryption.js.map