export interface ICryptoInfo {
    oldKey: string;
    md5?: string;
    /** Legacy AES-128-CBC key. Used only to decrypt old ciphertexts. */
    key: Buffer | null;
    /** Legacy AES-128-CBC IV. Used only to decrypt old ciphertexts. */
    iv: Buffer | null;
    /**
     * 32-byte AES-256-GCM key used for all new encryption.
     * Derived from {@link oldKey} by {@link Encryption.updateCryptoKeyIV};
     * derived lazily on first use when absent.
     */
    aeadKey?: Buffer | null;
}
/**
 * Computes the MD5 hash of a UTF-8 string.
 *
 * @param contents Text to hash.
 * @returns The MD5 digest as a lowercase hex string.
 */
export declare function md5(contents: string): string;
export declare class CryptoInfo implements ICryptoInfo {
    oldKey: string;
    md5?: string;
    key: Buffer | null;
    iv: Buffer | null;
    aeadKey: Buffer | null;
}
export declare class Encryption {
    private static readonly AES_ALGORITHM;
    private static readonly UTF8_DECODER;
    /**
     * Encodes a UTF-8 string as hexadecimal.
     *
     * @param str Text to encode.
     * @returns The hex representation of the string's UTF-8 bytes.
     */
    static utf8ToHex(str: string): string;
    /**
     * Decodes a hexadecimal string into UTF-8 text.
     *
     * @param str Hex string to decode.
     * @returns The decoded text.
     */
    static hexToUtf8(str: string): string;
    /**
     * Computes the MD5 hash of a string; alias for md5.
     *
     * @param str Text to hash.
     * @returns The MD5 digest as a hex string.
     */
    static toMd5(str: string): string;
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
    static updateCryptoKeyIV(key: string): ICryptoInfo;
    /**
     * Derives a 32-byte AES-256-GCM key from secret material with scrypt.
     *
     * @param secret Passphrase bytes (or legacy key bytes when no passphrase is available).
     * @returns The derived 32-byte key.
     */
    private static deriveAeadKey;
    /**
     * Returns the AES-256-GCM key for the crypto info, deriving and caching it on first use when the info
     * was not created by {@link updateCryptoKeyIV}. Throws if there is no secret to derive it from.
     *
     * @param inf Crypto info.
     * @returns The 32-byte AES-256-GCM key.
     */
    private static getAeadKey;
    /**
     * Validates the crypto info and extracts its legacy key and IV. Throws an Error if either is missing or not a
     * 16-byte Buffer.
     *
     * @param inf Crypto info containing the key and IV.
     * @returns Object with the validated key and iv buffers.
     */
    private static getCryptoParams;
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
    static encrypt(plainText: string, inf: ICryptoInfo): string;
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
    static decrypt(encryptedText: string, inf: ICryptoInfo, allowLegacy?: boolean): string;
    /**
     * Decrypts and authenticates a v2 (AES-256-GCM) payload.
     *
     * @param payload Base64 of `iv | tag | ciphertext` (without the `v2.` prefix).
     * @param inf Crypto info.
     * @returns The decrypted text, or an empty string on failure.
     */
    private static decryptV2;
    /**
     * Decrypts a legacy base64 AES-128-CBC ciphertext (no integrity protection).
     *
     * @param encryptedText Base64 ciphertext.
     * @param inf Crypto info with the legacy key and IV.
     * @returns The decrypted text, or an empty string on failure.
     */
    private static decryptLegacy;
    /**
     * Encrypts text and hex-encodes the base64 ciphertext.
     *
     * @param plainText Text to encrypt.
     * @param inf Crypto info with the key and IV.
     * @returns The hex-encoded ciphertext.
     */
    static encryptToHex(plainText: string, inf: ICryptoInfo): string;
    /**
     * Decrypts hex-encoded ciphertext produced by encryptToHex.
     *
     * @param encryptedText Hex-encoded ciphertext.
     * @param inf Crypto info (see {@link updateCryptoKeyIV}).
     * @param allowLegacy Whether to accept the unauthenticated legacy format (see {@link decrypt}). Default `true`.
     * @returns The decrypted text, or an empty string on failure.
     */
    static decryptFromHex(encryptedText: string, inf: ICryptoInfo, allowLegacy?: boolean): string;
    /**
     * Encrypts text and URI-encodes the base64 ciphertext so it is safe in URLs.
     *
     * @param plainText Text to encrypt.
     * @param inf Crypto info with the key and IV.
     * @returns The URI-encoded ciphertext.
     */
    static encryptUri(plainText: string, inf: ICryptoInfo): string;
    /**
     * Decodes URI-encoded ciphertext and decrypts it.
     *
     * @param encryptedText URI-encoded ciphertext.
     * @param inf Crypto info (see {@link updateCryptoKeyIV}).
     * @param allowLegacy Whether to accept the unauthenticated legacy format (see {@link decrypt}). Default `true`.
     * @returns The decrypted text, or an empty string if decoding or decryption fails.
     */
    static decryptUri(encryptedText: string, inf: ICryptoInfo, allowLegacy?: boolean): string;
}
