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
exports.setTrustProxy = setTrustProxy;
exports.getTrustProxy = getTrustProxy;
exports.parseIp = parseIp;
exports.firstHeader = firstHeader;
exports.isLoopback = isLoopback;
exports.isTrustedProxy = isTrustedProxy;
exports.getPeerIp = getPeerIp;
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
 * - {@link firstHeader} - extracts the first valid IP from a header value.
 * - {@link getPeerIp} - the address of the directly connected peer (cannot be spoofed by headers).
 * - {@link getClientIp} - resolves the client IP of an incoming request, reading
 *   proxy headers only when the direct peer is a trusted proxy.
 * - {@link isTrustedProxy} / {@link setTrustProxy} - the proxy trust policy.
 *
 * Proxy trust policy (environment variable `CW_TRUST_PROXY`, read once at startup):
 * - `auto` (default, or unset): trust proxy headers only when the direct peer is a
 *   loopback, private (RFC 1918 / ULA) or link-local address, or a pipe / unix socket
 *   (no address, e.g. iisnode).
 * - `true` / `1`: always trust proxy headers (only safe if the server is reachable
 *   exclusively through your proxy).
 * - `false` / `0`: never trust proxy headers; always use the socket address.
 */
const node_net_1 = require("node:net");
/**
 * Parses a `CW_TRUST_PROXY` style value into a {@link TrustProxyMode}.
 *
 * @param value Raw value (`true`/`1`, `false`/`0`, anything else = `auto`).
 * @returns The trust mode.
 */
function _parseTrustMode(value) {
    switch ((value !== null && value !== void 0 ? value : '').trim().toLowerCase()) {
        case 'true':
        case '1':
        case 'all': return 'all';
        case 'false':
        case '0':
        case 'none': return 'none';
        default: return 'auto';
    }
}
let _trustMode = _parseTrustMode(process.env.CW_TRUST_PROXY);
/**
 * Overrides the proxy trust policy at runtime (instead of the `CW_TRUST_PROXY` environment variable).
 *
 * @param mode `true` = always trust proxy headers, `false` = never, `'auto'` = trust only
 * loopback / private / pipe peers (default).
 *
 * @example
 * setTrustProxy(false); // server is exposed directly to the internet
 */
function setTrustProxy(mode) {
    _trustMode = mode === true ? 'all' : mode === false ? 'none' : mode;
}
/**
 * Gets the current proxy trust policy.
 *
 * @returns The active {@link TrustProxyMode}.
 */
function getTrustProxy() {
    return _trustMode;
}
const BRACKETED_RE = /^\[([^\]]+)\](?::\d+)?$/;
const IPV4_PORT_RE = /^\d{1,3}(?:\.\d{1,3}){3}:\d+$/;
const MAPPED_HEX_RE = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/;
const MAPPED_PREFIX = '::ffff:';
/**
 * Bounded cache for IPv6 canonicalization (the WHATWG URL round trip is the expensive part of
 * {@link parseIp}). Clients repeat, so hits are common. Cleared when full, so it cannot grow
 * without limit even if an attacker sends many distinct addresses.
 */
const IPV6_CACHE_MAX = 1024;
const _ipv6Cache = new Map();
/**
 * Converts a valid IPv6 address (no brackets, no zone) to its canonical form, converting
 * IPv4-mapped addresses to dotted IPv4.
 *
 * @param ip Valid IPv6 address.
 * @returns Canonical address.
 */
function _canonicalIpv6(ip) {
    const cached = _ipv6Cache.get(ip);
    if (cached !== undefined)
        return cached;
    // Canonical IPv6 representation.
    let result = new URL(`http://[${ip}]/`).hostname.slice(1, -1).toLowerCase();
    // IPv4-mapped IPv6: ::ffff:192.168.1.1
    // WHATWG URL serializes this as ::ffff:c0a8:101.
    const mapped = MAPPED_HEX_RE.exec(result);
    if (mapped) {
        const hi = parseInt(mapped[1], 16);
        const lo = parseInt(mapped[2], 16);
        result = `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
    }
    if (_ipv6Cache.size >= IPV6_CACHE_MAX) {
        _ipv6Cache.clear();
    }
    _ipv6Cache.set(ip, result);
    return result;
}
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
 * Performance: plain IPv4 and `::ffff:a.b.c.d` (what Node reports for IPv4 clients on a
 * dual-stack listener) take a fast path; other IPv6 results are cached.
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
    if (ip.charCodeAt(0) === 91 /* [ */) {
        const match = BRACKETED_RE.exec(ip);
        if (!match)
            return undefined;
        ip = match[1];
    }
    else if (ip.indexOf(':') === ip.lastIndexOf(':') && ip.indexOf(':') > 0 && IPV4_PORT_RE.test(ip)) {
        // IPv4:port (exactly one colon)
        ip = ip.slice(0, ip.indexOf(':'));
    }
    // Remove IPv6 zone identifier.
    const zoneIndex = ip.indexOf('%');
    if (zoneIndex !== -1) {
        ip = ip.slice(0, zoneIndex);
    }
    // Fast path: IPv4-mapped IPv6 in dotted form (::ffff:a.b.c.d), case-insensitive.
    if (ip.length > MAPPED_PREFIX.length &&
        ip.slice(0, MAPPED_PREFIX.length).toLowerCase() === MAPPED_PREFIX) {
        const v4 = ip.slice(MAPPED_PREFIX.length);
        if ((0, node_net_1.isIP)(v4) === 4)
            return v4;
    }
    const version = (0, node_net_1.isIP)(ip);
    if (version === 4) {
        return ip;
    }
    if (version !== 6) {
        return undefined;
    }
    return _canonicalIpv6(ip);
}
/**
 * Returns the first valid IP address found in an HTTP header value.
 *
 * The header is treated as a comma-separated list. Entries are scanned left to right;
 * each one is normalized with {@link parseIp}, and invalid entries are skipped.
 *
 * If the header is given as an array (repeated header lines), only the
 * first element is examined.
 *
 * Note: for `X-Forwarded-For` the left-most entry is supplied by the client and can be
 * forged; {@link getClientIp} therefore reads that header right to left instead.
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
    // Common case: a single address, no allocation.
    let start = 0;
    let comma = header.indexOf(',');
    if (comma === -1)
        return parseIp(header);
    while (true) {
        const ip = parseIp(header.slice(start, comma === -1 ? undefined : comma));
        if (ip)
            return ip;
        if (comma === -1)
            return undefined;
        start = comma + 1;
        comma = header.indexOf(',', start);
    }
}
/**
 * Checks whether an address belongs to a loopback range (127.0.0.0/8 or ::1).
 *
 * @param ip Canonical IP address (see {@link parseIp}).
 * @returns True for loopback addresses.
 */
function isLoopback(ip) {
    if (!ip)
        return false;
    return ip === '::1' || ip.startsWith('127.');
}
/**
 * Checks whether an address is loopback, private (10/8, 172.16/12, 192.168/16, fc00::/7)
 * or link-local (169.254/16, fe80::/10).
 *
 * @param ip Canonical IP address (see {@link parseIp}).
 * @returns True for loopback, private and link-local addresses.
 */
function _isPrivateOrLocal(ip) {
    if (isLoopback(ip))
        return true;
    if (ip.indexOf(':') === -1) {
        // IPv4
        if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.'))
            return true;
        if (ip.startsWith('172.')) {
            const second = parseInt(ip.slice(4, ip.indexOf('.', 4)), 10);
            return second >= 16 && second <= 31;
        }
        return false;
    }
    // IPv6 (canonical lowercase form)
    const c0 = ip.charCodeAt(0);
    if ((ip.startsWith('fc') || ip.startsWith('fd')) && ip.indexOf(':') === 4)
        return true; // fc00::/7
    return c0 === 102 /* f */ && /^fe[89ab][0-9a-f]:/.test(ip); // fe80::/10
}
/**
 * Decides whether a direct peer may set forwarding headers, according to the current
 * trust policy (see {@link setTrustProxy}).
 *
 * @param peer Canonical address of the directly connected peer, or `undefined` for a
 * pipe / unix socket (e.g. iisnode).
 * @returns True if proxy headers from this peer should be trusted.
 */
function isTrustedProxy(peer) {
    switch (_trustMode) {
        case 'all': return true;
        case 'none': return false;
        default:
            // No address: named pipe / unix domain socket - only a local process can connect.
            if (peer === undefined)
                return true;
            return _isPrivateOrLocal(peer);
    }
}
/**
 * Returns the address of the directly connected peer (the TCP socket address).
 *
 * This value cannot be influenced by request headers. Behind a proxy it is the proxy's address.
 *
 * @param req - The incoming request.
 * @returns The canonical peer address, or `undefined` for pipes / unix sockets or a destroyed socket.
 */
function getPeerIp(req) {
    var _a;
    return parseIp((_a = req.socket) === null || _a === void 0 ? void 0 : _a.remoteAddress);
}
/**
 * Picks the client address from an `X-Forwarded-For` value, reading right to left and
 * skipping hops that are trusted proxies. Each proxy appends the address it received the
 * request from, so the right-most untrusted entry is the first one a trusted proxy saw
 * directly; entries to its left were supplied by the client and may be forged.
 *
 * In `all` trust mode the left-most valid entry is returned (every hop is trusted).
 *
 * @param value Header value.
 * @returns The client address, or `undefined` if no valid entry exists.
 */
function _fromForwardedFor(value) {
    if (!value)
        return undefined;
    const header = Array.isArray(value) ? value.join(',') : value;
    if (_trustMode === 'all')
        return firstHeader(header);
    let end = header.length;
    let fallback;
    while (end > 0) {
        const comma = header.lastIndexOf(',', end - 1);
        const ip = parseIp(header.slice(comma + 1, end));
        if (ip) {
            if (!isTrustedProxy(ip))
                return ip;
            fallback = ip; // every hop so far is a trusted proxy; remember the left-most one
        }
        end = comma; // -1 ends the loop
    }
    return fallback;
}
/**
 * Resolves the IP address of the client that sent the request.
 *
 * When the direct peer is a trusted proxy (see {@link isTrustedProxy}), sources are
 * checked in this order and the first valid address wins:
 * 1. `X-Real-IP` header.
 * 2. `X-Forwarded-For` header (right-most untrusted hop).
 * 3. The socket's `remoteAddress`.
 *
 * Otherwise forwarding headers are ignored and the socket address is used, so a client
 * that connects directly cannot spoof its address.
 *
 * Every candidate is normalized with {@link parseIp}, so the returned value is always in
 * canonical form (e.g. IPv4-mapped IPv6 addresses are returned as plain IPv4).
 *
 * IMPORTANT (security):
 * Your proxy must set or overwrite the header it uses (e.g. nginx
 * `proxy_set_header X-Real-IP $remote_addr;`). A proxy that passes a client's
 * `X-Real-IP` through unchanged lets that client choose its address. Do not use this value
 * on its own for authentication or access control; use {@link getPeerIp} when you need
 * the address that actually connected.
 *
 * @param req - The incoming request.
 *
 * @returns The canonical client IP address, or an empty string (`''`) if no valid address
 * could be determined (e.g. pipe connection without forwarding headers).
 *
 * @example
 * // Behind nginx with `proxy_set_header X-Real-IP $remote_addr;`
 * const ip = getClientIp(req); // e.g. '203.0.113.7'
 */
function getClientIp(req) {
    var _a, _b, _c;
    const peer = getPeerIp(req);
    if (!isTrustedProxy(peer)) {
        return peer !== null && peer !== void 0 ? peer : '';
    }
    return ((_c = (_b = (_a = firstHeader(req.headers['x-real-ip'])) !== null && _a !== void 0 ? _a : _fromForwardedFor(req.headers['x-forwarded-for'])) !== null && _b !== void 0 ? _b : peer) !== null && _c !== void 0 ? _c : '');
}
//# sourceMappingURL=network-utils.js.map