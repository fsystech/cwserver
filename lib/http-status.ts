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

// 9:10 PM 5/2/2020
// by rajib chy
import type { IResInfo } from './app-static';
import { ResInfo } from './app-static';
import { HttpStatusCode } from './http-status-code';

export type Dict<T> = Record<string | number, T | undefined>;

/**
 * Provides utility methods for HTTP status code lookup, validation,
 * classification, and response information generation.
 */
export class HttpStatus {

    /**
     * Exposes the read-only table of supported HTTP status codes
     * and their corresponding descriptions.
     */
    static get statusCode(): Readonly<Record<number, string>> {
        return HttpStatusCode;
    }

    /**
     * Returns the description associated with a supported HTTP status code.
     *
     * @param statusCode HTTP status code.
     * @returns The corresponding status description.
     * @throws {RangeError} If the status code is not supported.
     */
    static getDescription(statusCode: number): string {
        const description = HttpStatusCode[statusCode];

        if (description)
            return description;

        throw new RangeError(
            `Unsupported HTTP status code: ${statusCode}.`
        );
    }

    /**
     * Extracts a supported HTTP status code from a file path or filename.
     *
     * Supports both Windows and Unix-style path separators.
     *
     * @param path File path or filename, such as `/errors/404.html`.
     * @param statusCode Fallback status code.
     * @returns The extracted status code, or the fallback if invalid.
     */
    static fromPath(path: string, statusCode: number): number {
        const separatorIndex = Math.max(
            path.lastIndexOf("/"),
            path.lastIndexOf("\\")
        );

        const fileName = path.substring(separatorIndex + 1);
        const extensionIndex = fileName.lastIndexOf(".");

        if (extensionIndex < 0)
            return statusCode;

        const name = fileName.substring(0, extensionIndex);

        if (!/^\d{3}$/.test(name))
            return statusCode;

        const code = Number(name);

        return this.isValidCode(code) ? code : statusCode;
    }

    /**
     * Determines whether the specified HTTP status code exists
     * in the supported status code table.
     *
     * @param statusCode HTTP status code to validate.
     * @returns True if the status code is supported; otherwise, false.
     */
    static isValidCode(statusCode: number): boolean {
        return Number.isInteger(statusCode) &&
            statusCode >= 100 &&
            statusCode <= 599 &&
            typeof HttpStatusCode[statusCode] === "string";
    }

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
    static getResInfo(path: string | number, code: number): IResInfo {
        const out: IResInfo = new ResInfo();

        out.code = typeof path === "number"
            ? path
            : this.fromPath(path, code);

        out.isValid = this.isValidCode(out.code);
        out.isErrorCode = out.isValid && this.isErrorCode(out.code);
        out.isInternalErrorCode = out.isErrorCode && out.code === 500;

        if (out.isErrorCode) {
            out.description = this.getDescription(out.code);
        }

        return out;
    }

    /**
     * Determines whether a filename without its extension represents
     * a supported HTTP client or server error status code.
     *
     * @param name Filename without its extension, such as `404`.
     * @returns True if the filename represents a supported error code.
     */
    static isErrorFileName(name: string): boolean {
        return /^[45]\d{2}$/.test(name) &&
            this.isValidCode(Number(name));
    }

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
    static isErrorCode(code: number): boolean {
        if (!Number.isInteger(code) || code < 100 || code > 599) {
            throw new RangeError(
                `Invalid HTTP status code: ${code}.`
            );
        }

        return code >= 400;
    }
}