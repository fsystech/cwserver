import type { IResInfo } from './app-static';
export type Dict<T> = Record<string | number, T | undefined>;
/**
 * Provides utility methods for HTTP status code lookup, validation,
 * classification, and response information generation.
 */
export declare class HttpStatus {
    /**
     * Exposes the read-only table of supported HTTP status codes
     * and their corresponding descriptions.
     */
    static get statusCode(): Readonly<Record<number, string>>;
    /**
     * Returns the description associated with a supported HTTP status code.
     *
     * @param statusCode HTTP status code.
     * @returns The corresponding status description.
     * @throws {RangeError} If the status code is not supported.
     */
    static getDescription(statusCode: number): string;
    /**
     * Extracts a supported HTTP status code from a file path or filename.
     *
     * Supports both Windows and Unix-style path separators.
     *
     * @param path File path or filename, such as `/errors/404.html`.
     * @param statusCode Fallback status code.
     * @returns The extracted status code, or the fallback if invalid.
     */
    static fromPath(path: string, statusCode: number): number;
    /**
     * Determines whether the specified HTTP status code exists
     * in the supported status code table.
     *
     * @param statusCode HTTP status code to validate.
     * @returns True if the status code is supported; otherwise, false.
     */
    static isValidCode(statusCode: number): boolean;
    /**
     * Creates response information from an HTTP status code or file path.
     *
     * Populates status validity, error classification, and the
     * corresponding description for HTTP error responses.
     *
     * @param path HTTP status code or error page path.
     * @param code Fallback status code.
     * @returns The populated response information.
     */
    static getResInfo(path: string | number, code: number): IResInfo;
    /**
     * Determines whether a filename without its extension represents
     * a supported HTTP client or server error status code.
     *
     * @param name Filename without its extension, such as `404`.
     * @returns True if the filename represents a supported error code.
     */
    static isErrorFileName(name: string): boolean;
    /**
     * Determines whether an HTTP status code belongs to the
     * client error (4xx) or server error (5xx) class.
     *
     * @remarks
     * This method validates the HTTP status code range but does not
     * require the code to exist in the supported status code table.
     *
     * @param code HTTP status code to classify.
     * @returns True if the status code is between 400 and 599.
     * @throws {RangeError} If the code is outside the valid HTTP status range.
     */
    static isErrorCode(code: number): boolean;
}
