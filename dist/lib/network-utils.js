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
exports.parseIp = parseIp;
exports.firstHeader = firstHeader;
exports.getClientIp = getClientIp;
// 2:52 PM 11/16/2026
// by rajib chy
/**
 * @fileoverview
 * Network helper utilities for resolving and normalizing client IP addresses.
 *
 * Provides:
 * - {@link parseIp} - validates a raw IP string and converts it to a single
 *   canonical form, so the same client always produces the same value
 *   (useful for logging, rate limiting, and allow/deny lists).
 * - {@link firstHeader} - extracts the first valid IP from a proxy header
 *   such as `X-Forwarded-For`.
 * - {@link getClientIp} - resolves the client IP of an incoming request.
 */
const node_net_1 = require("node:net");
/**
 * Validates and normalizes a raw IP address string into a canonical form.
 *
 * Normalization rules:
 * - Leading and trailing whitespace is trimmed.
 * - **Bracketed IPv6**, with or without a port (`[::1]`, `[2001:db8::1]:443`):
 *   brackets and port are removed.
 * - **IPv4 with port** (`203.0.113.7:8080`): the port is removed.
 * - **IPv6 zone identifier** (`fe80::1%eth0`): the `%zone` suffix is removed.
 * - **IPv4**: returned unchanged.
 * - **IPv6**: converted to its lowercase, compressed canonical form
 *   (RFC 5952 style, as serialized by the WHATWG URL parser),
 *   e.g. `2001:0DB8:0000:0000:0000:0000:0000:0001` -> `2001:db8::1`.
 * - **IPv4-mapped IPv6** (`::ffff:192.168.1.1` or `::ffff:c0a8:101`):
 *   converted to dotted IPv4, e.g. `192.168.1.1`.
 *
 * Anything that is not a valid IPv4 or IPv6 address after these steps
 * (host names, malformed brackets, unbracketed IPv6 with a port,
 * empty strings, etc.) yields `undefined`.
 *
 * @param raw - The raw IP address, typically taken from a socket's
 * `remoteAddress` or from a proxy header. `null` and `undefined` are accepted.
 *
 * @returns The canonical IP address, or `undefined` if `raw` is empty
 * or not a valid IP address.
 *
 * @example
 * parseIp(' 203.0.113.7 ');          // '203.0.113.7'
 * parseIp('203.0.113.7:8080');       // '203.0.113.7'
 * parseIp('[2001:DB8::1]:443');      // '2001:db8::1'
 * parseIp('fe80::1%eth0');           // 'fe80::1'
 * parseIp('::ffff:192.168.1.1');     // '192.168.1.1'
 * parseIp('localhost');              // undefined
 * parseIp(undefined);                // undefined
 */
function parseIp(raw) {
    if (!raw)
        return undefined;
    let ip = raw.trim();
    if (!ip)
        return undefined;
    // [2001:db8::1]:443 or [::1]
    if (ip.startsWith('[')) {
        const match = /^\[([^\]]+)\](?::\d+)?$/.exec(ip);
        if (!match)
            return undefined;
        ip = match[1];
    }
    else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(ip)) {
        // IPv4:port
        ip = ip.slice(0, ip.lastIndexOf(':'));
    }
    // Remove IPv6 zone identifier.
    const zoneIndex = ip.indexOf('%');
    if (zoneIndex !== -1) {
        ip = ip.slice(0, zoneIndex);
    }
    const version = (0, node_net_1.isIP)(ip);
    if (version === 4) {
        return ip;
    }
    if (version !== 6) {
        return undefined;
    }
    // Canonical IPv6 representation.
    ip = new URL(`http://[${ip}]/`).hostname.slice(1, -1).toLowerCase();
    // IPv4-mapped IPv6: ::ffff:192.168.1.1
    // WHATWG URL serializes this as ::ffff:c0a8:101.
    const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip);
    if (mapped) {
        const hi = parseInt(mapped[1], 16);
        const lo = parseInt(mapped[2], 16);
        return [
            hi >> 8,
            hi & 0xff,
            lo >> 8,
            lo & 0xff
        ].join('.');
    }
    return ip;
}
/**
 * Returns the first valid IP address found in an HTTP header value.
 *
 * The header is treated as a comma-separated list (as used by
 * `X-Forwarded-For`, where the left-most entry is the original client).
 * Entries are scanned left to right; each one is normalized with
 * {@link parseIp}, and invalid entries are skipped.
 *
 * If the header is given as an array (repeated header lines), only the
 * first element is examined.
 *
 * @param value - The header value as exposed by Node's `IncomingHttpHeaders`:
 * a string, an array of strings, or `undefined` when the header is absent.
 *
 * @returns The first valid, canonical IP address, or `undefined` if the
 * header is missing, empty, or contains no valid IP address.
 *
 * @example
 * firstHeader('203.0.113.7, 10.0.0.1');      // '203.0.113.7'
 * firstHeader('unknown, 10.0.0.1');          // '10.0.0.1'
 * firstHeader(['[2001:db8::1]:443']);        // '2001:db8::1'
 * firstHeader(undefined);                    // undefined
 */
function firstHeader(value) {
    const header = Array.isArray(value) ? value[0] : value;
    if (!header)
        return undefined;
    for (const entry of header.split(',')) {
        const ip = parseIp(entry.trim());
        if (ip)
            return ip;
    }
    return undefined;
}
/**
 * Resolves the IP address of the client that sent the request.
 *
 * Sources are checked in the following order, and the first valid
 * address wins:
 * 1. `X-Real-IP` header.
 * 2. `X-Forwarded-For` header (first valid entry, see {@link firstHeader}).
 * 3. The socket's `remoteAddress` (the directly connected peer).
 *
 * Every candidate is normalized with {@link parseIp}, so the returned
 * value is always in canonical form (e.g. IPv4-mapped IPv6 addresses
 * are returned as plain IPv4).
 *
 * IMPORTANT (security):
 * `X-Real-IP` and `X-Forwarded-For` are set by the client unless a
 * reverse proxy overwrites them. They must only be trusted when the
 * server is reachable exclusively through a trusted reverse proxy
 * (e.g. nginx, a load balancer) that sets or sanitizes these headers.
 * If the server is exposed directly, a client can spoof its IP address
 * by sending these headers, so do not rely on this value for
 * authentication or access control in that setup.
 *
 * @param req - The incoming request.
 *
 * @returns The canonical client IP address, or an empty string (`''`)
 * if no valid address could be determined (e.g. the socket is already
 * destroyed and no forwarding headers are present).
 *
 * @example
 * // Behind nginx with `proxy_set_header X-Real-IP $remote_addr;`
 * const ip = getClientIp(req); // e.g. '203.0.113.7'
 */
function getClientIp(req) {
    var _a, _b, _c;
    return ((_c = (_b = (_a = firstHeader(req.headers['x-real-ip'])) !== null && _a !== void 0 ? _a : firstHeader(req.headers['x-forwarded-for'])) !== null && _b !== void 0 ? _b : parseIp(req.socket.remoteAddress)) !== null && _c !== void 0 ? _c : '');
}
//# sourceMappingURL=network-utils.js.map