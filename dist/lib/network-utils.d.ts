import type { IRequest } from './request';
/** Proxy trust mode. See the file overview. */
export type TrustProxyMode = 'auto' | 'all' | 'none';
/**
 * Overrides the proxy trust policy at runtime (instead of the `CW_TRUST_PROXY` environment variable).
 *
 * @param mode `true` = always trust proxy headers, `false` = never, `'auto'` = trust only
 * loopback / private / pipe peers (default).
 *
 * @example
 * setTrustProxy(false); // server is exposed directly to the internet
 */
export declare function setTrustProxy(mode: boolean | TrustProxyMode): void;
/**
 * Gets the current proxy trust policy.
 *
 * @returns The active {@link TrustProxyMode}.
 */
export declare function getTrustProxy(): TrustProxyMode;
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
export declare function parseIp(raw?: string | null): string | undefined;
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
export declare function firstHeader(value: string | string[] | undefined): string | undefined;
/**
 * Checks whether an address belongs to a loopback range (127.0.0.0/8 or ::1).
 *
 * @param ip Canonical IP address (see {@link parseIp}).
 * @returns True for loopback addresses.
 */
export declare function isLoopback(ip: string | undefined): boolean;
/**
 * Decides whether a direct peer may set forwarding headers, according to the current
 * trust policy (see {@link setTrustProxy}).
 *
 * @param peer Canonical address of the directly connected peer, or `undefined` for a
 * pipe / unix socket (e.g. iisnode).
 * @returns True if proxy headers from this peer should be trusted.
 */
export declare function isTrustedProxy(peer: string | undefined): boolean;
/**
 * Returns the address of the directly connected peer (the TCP socket address).
 *
 * This value cannot be influenced by request headers. Behind a proxy it is the proxy's address.
 *
 * @param req - The incoming request.
 * @returns The canonical peer address, or `undefined` for pipes / unix sockets or a destroyed socket.
 */
export declare function getPeerIp(req: IRequest): string | undefined;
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
export declare function getClientIp(req: IRequest): string;
