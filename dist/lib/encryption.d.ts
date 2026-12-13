/** Secret material used by the authenticated encryption helpers. */
export interface ICryptoInfo {
    /** Passphrase used to derive the AES-256-GCM key when it is not cached. */
    oldKey: string;
    /** 32-byte AES-256-GCM key, derived with scrypt and cached on first use. */
    aeadKey?: Buffer | null;
}
/**
 * Computes the MD5 hash of a UTF-8 string.
 *
 * @param contents Text to hash.
 * @returns The MD5 digest as a lowercase hex string.
 */
export declare function md5(contents: string): string;
/** Mutable passphrase and derived-key storage. */
export declare class CryptoInfo implements ICryptoInfo {
    oldKey: string;
    aeadKey: Buffer | null;
}
/** AES-256-GCM encryption, authenticated decryption and encoding helpers. */
export declare class Encryption {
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
     * Derives and caches a 32-byte AES-256-GCM key from a passphrase using scrypt.
     * Call once during initialization to avoid repeating key derivation per request.
     * Each encryption generates its own random IV; no IV is stored in the crypto info.
     *
     * @param key Passphrase used for key derivation.
     * @returns Crypto info containing the passphrase and derived key.
     */
    static updateCryptoKeyIV(key: string): ICryptoInfo;
    /**
     * Derives a 32-byte AES-256-GCM key with scrypt.
     *
     * @param secret UTF-8 passphrase bytes.
     * @returns The derived key.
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
     * Only the `v2.`-prefixed AES-256-GCM format is accepted.
     *
     * @param encryptedText Ciphertext produced by {@link encrypt}.
     * @param inf Crypto info (see {@link updateCryptoKeyIV}).
     * @returns The decrypted text, or an empty string on failure.
     */
    static decrypt(encryptedText: string, inf: ICryptoInfo): string;
    /**
     * Decrypts and authenticates a v2 (AES-256-GCM) payload.
     *
     * @param payload Base64 of `iv | tag | ciphertext` (without the `v2.` prefix).
     * @param inf Crypto info.
     * @returns The decrypted text, or an empty string on failure.
     */
    private static decryptV2;
    /**
     * Encrypts text and hex-encodes the complete `v2.`-prefixed ciphertext.
     *
     * @param plainText Text to encrypt.
     * @param inf Crypto info containing a derived key or passphrase.
     * @returns The hex-encoded ciphertext.
     */
    static encryptToHex(plainText: string, inf: ICryptoInfo): string;
    /**
     * Decrypts hex-encoded ciphertext produced by encryptToHex.
     *
     * @param encryptedText Hex-encoded ciphertext.
     * @param inf Crypto info (see {@link updateCryptoKeyIV}).
     * @returns The decrypted text, or an empty string on failure.
     */
    static decryptFromHex(encryptedText: string, inf: ICryptoInfo): string;
    /**
     * Encrypts text and URI-encodes the complete ciphertext for use in URLs.
     *
     * @param plainText Text to encrypt.
     * @param inf Crypto info containing a derived key or passphrase.
     * @returns The URI-encoded ciphertext.
     */
    static encryptUri(plainText: string, inf: ICryptoInfo): string;
    /**
     * Decodes URI-encoded ciphertext and decrypts it.
     *
     * @param encryptedText URI-encoded ciphertext.
     * @param inf Crypto info (see {@link updateCryptoKeyIV}).
     * @returns The decrypted text, or an empty string if decoding or decryption fails.
     */
    static decryptUri(encryptedText: string, inf: ICryptoInfo): string;
}
