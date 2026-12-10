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
Object.defineProperty(exports, "__esModule", { value: true });
exports.safeJsonStringify = safeJsonStringify;
exports.safeJsonParse = safeJsonParse;
exports.normalizeFormPayload = normalizeFormPayload;
// 11:55 PM 12/4/2026
// by rajib chy
/**
 * Property keys that may introduce prototype pollution vulnerabilities
 * when an untrusted payload is merged into or assigned to another object.
 */
const UNSAFE_PROPERTY_KEYS = new Set([
    '__proto__',
    'constructor',
    'prototype'
]);
/**
 * Matches ASCII control characters, including DEL,
 * while preserving horizontal tabs (TAB), line feeds (LF),
 * and carriage returns (CR).
 */
const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
/**
 * Safely serializes a value into a JSON string while excluding
 * property keys associated with prototype pollution.
 *
 * @param value The value to serialize.
 * @returns The serialized JSON string, or an empty string if
 * serialization fails or produces no result.
 */
function safeJsonStringify(value) {
    var _a;
    try {
        return (_a = JSON.stringify(value, (key, val) => {
            if (UNSAFE_PROPERTY_KEYS.has(key))
                return undefined;
            // tslint:disable-next-line: typeof-compare (tslint 5.x predates bigint)
            if (typeof (val) === 'bigint')
                return val.toString();
            return val;
        })) !== null && _a !== void 0 ? _a : "";
    }
    catch (_b) {
        return "";
    }
}
/**
 * Safely parses a JSON string while excluding
 * property keys associated with prototype pollution.
 *
 * @param json The JSON string to parse.
 * @returns The parsed value, or undefined if parsing fails.
 */
function safeJsonParse(json) {
    try {
        return JSON.parse(json, (key, value) => {
            if (UNSAFE_PROPERTY_KEYS.has(key))
                return undefined;
            return value;
        });
    }
    catch (_a) {
        return undefined;
    }
}
/**
 * Normalizes an individual form value into a transport-compatible
 * primitive value.
 *
 * Normalization rules:
 * - Strings are optionally stripped of unsupported control characters.
 * - Booleans, null, and undefined are preserved.
 * - Finite numbers are preserved; NaN and Infinity become null.
 * - BigInt values are converted to decimal strings.
 * - Objects and arrays are serialized into JSON strings.
 * - Functions, symbols, and unsupported types are rejected.
 *
 * @param value The form value to normalize.
 * @param sanitize Whether to remove unsupported ASCII control
 * characters from string values.
 * @returns A result indicating whether the value should be retained,
 * together with its normalized value, when applicable.
 */
function _normalizeFormValue(value, sanitize) {
    if (value === null || value === undefined)
        return { keep: true, value };
    switch (typeof value) {
        case 'string':
            return {
                keep: true,
                value: sanitize
                    ? value.replace(CONTROL_CHARS_REGEX, '')
                    : value
            };
        case 'boolean':
            return { keep: true, value };
        case 'number':
            return {
                keep: true,
                value: Number.isFinite(value) ? value : null
            };
        case 'bigint':
            return {
                keep: true,
                value: value.toString()
            };
        case 'object': {
            const serialized = safeJsonStringify(value);
            if (!serialized)
                return { keep: false };
            const parsed = safeJsonParse(serialized);
            if (parsed === undefined)
                return { keep: false };
            return {
                keep: true,
                value: parsed
            };
        }
        default:
            // Reject executable or unsupported value types.
            return { keep: false };
    }
}
/**
 * Normalizes a form payload for network transmission by removing
 * potentially unsafe property keys and converting unsupported values
 * into transport-compatible primitive representations.
 *
 * Processing rules:
 * - Removes top-level property keys associated with prototype pollution.
 * - Removes function and symbol values.
 * - Converts objects and arrays into JSON strings.
 * - Converts BigInt values into decimal strings.
 * - Replaces non-finite numbers with null.
 * - Optionally removes unsupported ASCII control characters from
 *   top-level string values.
 *
 * Only enumerable own string-keyed properties are processed.
 * Nested objects are serialized rather than recursively sanitized.
 *
 * @remarks
 * This function mutates the supplied object in place.
 * It provides payload normalization and basic defensive filtering,
 * but does not replace server-side validation or security controls.
 *
 * @param obj The form payload to normalize.
 * @param sanitize Whether to remove unsupported ASCII control
 * characters from string values. Defaults to false.
 * @returns The original object after normalization, allowing chaining.
 */
function normalizeFormPayload(obj, sanitize = false) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj))
        return obj;
    for (const prop of Object.keys(obj)) {
        if (UNSAFE_PROPERTY_KEYS.has(prop)) {
            delete obj[prop];
            continue;
        }
        const { keep, value } = _normalizeFormValue(obj[prop], sanitize);
        if (keep) {
            obj[prop] = value;
        }
        else {
            delete obj[prop];
        }
    }
    return obj;
}
//# sourceMappingURL=form-sanitize.js.map