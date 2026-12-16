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

// 4:03 PM 2/7/2026
// by rajib chy

import { URL, UrlWithParsedQuery } from 'node:url';

/** Characters stripped from request paths by {@link escapePath}. */
const UNSAFE_PATH_CHARS_RE = /[%=<>&]/g;

/** Matches an absolute (`scheme://`) or protocol-relative (`//`) URL. */
const SCHEME_SLASHES_RE = /^(?:[a-z][a-z\d+.-]*:)?\/\//i;

/**
 * Matches a plain path that `new URL()` would return unchanged: no query, escapes, empty segments or
 * segments starting with a dot.
 */
const PLAIN_PATH_RE = /^(?:\/[\w-][\w.-]*)+\/?$/;

/**
 * Parses an HTTP `Cookie` header into a dictionary of cookie names and values.
 *
 * @param cook - The cookie data. This may be:
 * - A raw `Cookie` header string.
 * - An array of cookie strings.
 * - An existing cookie dictionary, which is returned unchanged.
 * - `undefined`.
 *
 * @returns A dictionary of parsed cookies. Returns an empty object if
 * `cook` is `undefined` or otherwise falsy.
 */
export function parseCookie(
    cook: undefined | string[] | string | { [x: string]: any; }
): Record<string, string> {

    if (!cook)
        return {} as Record<string, string>;

    if (typeof cook === 'object' && !Array.isArray(cook))
        return cook as Record<string, string>;

    if (Array.isArray(cook))
        return getCook(cook);

    return getCook(cook.split(';'));
}

/**
 * Parses an array of cookie name-value pairs into a dictionary.
 *
 * @param cooks - An array of cookie strings in the form `"name=value"`.
 * @returns A dictionary containing the parsed cookie names and values.
 * Invalid entries that do not contain an equals sign (`=`) are ignored.
 */
function getCook(cooks: string[]): Record<string, string> {
    const cookies: Record<string, string> = {};

    for (const value of cooks) {

        const index = value.indexOf('=');

        if (index < 0)
            continue;

        cookies[
            value.substring(0, index).trim()
        ] = value.substring(index + 1).trim();
    }

    return cookies;
}

/**
 * Strips characters (percent, equals, angle brackets, ampersand) that are unsafe in a path and trims
 * whitespace.
 *
 * @param unsafe Raw path text, may be empty or null.
 * @returns The cleaned path, or an empty string when input is empty.
 */
export function escapePath(unsafe?: string | null): string {
    if (!unsafe) return "";
    // Single pass instead of one replace() per character.
    return unsafe.replace(UNSAFE_PATH_CHARS_RE, "").trim();
}

/**
 * Parse a URL using the WHATWG URL API.
 *
 * Supports relative URLs, absolute URLs and protocol-relative URLs.
 * Avoids the deprecated Node.js url.parse() API.
 *
 * @param urlStr URL string to parse.
 * @returns Parsed URL with query parameters.
 */
export function parseUrl(urlStr?: string): UrlWithParsedQuery {

    if (!urlStr) {
        return Object.create({
            pathname: null,
            query: {}
        });
    }

    if (urlStr === "/" || PLAIN_PATH_RE.test(urlStr)) {
        return {
            auth: null, hash: null, host: null, hostname: null, port: null,
            href: urlStr, path: urlStr, pathname: urlStr,
            protocol: null, search: null, slashes: false,
            query: Object.create(null)
        };
    }

    try {

        const hasSlashes = SCHEME_SLASHES_RE.test(urlStr);
        const isRelative = !hasSlashes;

        const parsed = new URL(urlStr, "http://localhost");

        const query: UrlWithParsedQuery["query"] = Object.create(null);

        for (const [key, value] of parsed.searchParams) {

            const existing = query[key];

            if (existing) {
                if (Array.isArray(existing)) {
                    existing.push(value);
                } else {
                    query[key] = [existing as string, value];
                }
            } else {
                query[key] = value;
            }

        }

        const pathname = parsed.pathname;
        const search = parsed.search || null;

        return {
            auth: parsed.username || parsed.password
                ? `${parsed.username}:${parsed.password}`
                : null,

            hash: parsed.hash || null,

            host: isRelative ? null : parsed.host || null,
            hostname: isRelative ? null : parsed.hostname || null,
            port: isRelative ? null : parsed.port || null,

            href: isRelative ? urlStr : parsed.href,

            path: pathname + (search || ""),
            pathname,

            protocol: isRelative ? null : parsed.protocol || null,

            search,
            slashes: hasSlashes,

            query
        };

    } catch {
        return Object.create({
            pathname: null,
            query: {}
        });
    }
}

type Ctor<T = any> = new (...args: any[]) => T;

/**
 * Injects (copies) all prototype members (methods/getters/setters) from a source class
 * into a destination class prototype.
 *
 * This is useful when you want to "extend" built-in Node.js objects like
 * `IncomingMessage` or `ServerResponse` without using per-request
 * `Object.setPrototypeOf()` (which can be slower under heavy load).
 *
 * It preserves property descriptors, meaning:
 * - getters/setters remain getters/setters
 * - writable/enumerable/configurable flags are preserved
 *
 * ⚠️ Warning:
 * - If `overwrite=true`, existing destination prototype members will be replaced.
 * - Be careful not to overwrite Node.js internal methods such as `destroy()`, `end()`, etc.
 *
 * @template TSrc Source prototype type
 * @template TDst Destination prototype type
 *
 * @param srcCtor The source class (provides prototype members).
 * @param dstCtor The destination class (receives injected members).
 * @param overwrite If true, overwrites existing members in destination prototype.
 *
 * @example
 * injectPrototype(Request, IncomingMessage, true);
 * injectPrototype(Response, ServerResponse, true);
 */
export function injectPrototype<
    TSrc extends object,
    TDst extends object
>(
    srcCtor: Ctor<TSrc>,
    dstCtor: Ctor<TDst>,
    overwrite: boolean = false
): void {

    const src = srcCtor.prototype;
    const dst = dstCtor.prototype;

    for (const key of Reflect.ownKeys(src)) {
        if (key === "constructor") continue;

        if (!overwrite && Object.prototype.hasOwnProperty.call(dst, key)) {
            continue;
        }

        const desc = Object.getOwnPropertyDescriptor(src, key);
        if (desc) {
            Object.defineProperty(dst, key, desc);
        }
    }
}