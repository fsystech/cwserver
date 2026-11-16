import type { IRequest } from './request';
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
export declare function parseIp(raw?: string | null): string | undefined;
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
export declare function firstHeader(value: string | string[] | undefined): string | undefined;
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
export declare function getClientIp(req: IRequest): string;
