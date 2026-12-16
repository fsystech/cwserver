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
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.Response = void 0;
// 4:08 PM 2/7/2026
// by rajib chy
const node_http_1 = require("node:http");
const node_stream_1 = require("node:stream");
const node_stream_2 = require("node:stream");
const _zlib = __importStar(require("node:zlib"));
const node_util_1 = require("node:util");
const app_static_1 = require("./app-static");
const http_status_1 = require("./http-status");
const app_template_1 = require("./app-template");
const app_util_1 = require("./app-util");
const _mimeType = __importStar(require("./http-mime-types"));
/**
 * Minimum response size (in bytes) required before HTTP compression is applied.
 * Defaults to 8 KiB if the COMPRESSION_THRESHOLD environment variable is missing
 * or contains an invalid value.
 */
const COMPRESSION_THRESHOLD = (() => {
    const value = Number(process.env.COMPRESSION_THRESHOLD);
    return Number.isFinite(value) ? value : 8 * 1024;
})();
/**
 * Maximum payload size (in bytes) eligible for in-memory compression.
 *
 * Responses whose payload size is less than or equal to this limit are
 * compressed entirely in memory, allowing an accurate `Content-Length`
 * header to be sent. Larger responses are compressed using a streaming
 * pipeline to reduce peak memory usage.
 *
 * The value can be configured using the
 * `DEFAULT_MAX_MEMORY_COMPRESS_SIZE` environment variable.
 *
 * Default: `64 * 1024` (64 KiB)
 */
const DEFAULT_MAX_MEMORY_COMPRESS_SIZE = (() => {
    const value = Number(process.env.DEFAULT_MAX_MEMORY_COMPRESS_SIZE);
    return Number.isFinite(value) ? value : 64 * 1024;
})();
const GZIP_OPTIONS = {
    level: _zlib.constants.Z_DEFAULT_COMPRESSION
};
/**
 * Brotli quality used for responses that are compressed on the fly.
 *
 * Quality 11 (the zlib default) is meant for assets that are compressed once
 * and served many times; on a request path it is more than an order of
 * magnitude slower than quality 4-5 for a small gain in size.
 *
 * The value can be configured (0-11) using the `DEFAULT_BROTLI_QUALITY`
 * environment variable.
 *
 * Default: `4`
 */
const BROTLI_QUALITY = (() => {
    const value = Number(process.env.DEFAULT_BROTLI_QUALITY);
    return Number.isInteger(value) && value >= 0 && value <= 11 ? value : 4;
})();
const BROTLI_OPTIONS = {
    params: {
        [_zlib.constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY
    }
};
const _gzipAsync = (0, node_util_1.promisify)(_zlib.gzip);
const _brotliAsync = (0, node_util_1.promisify)(_zlib.brotliCompress);
class Response extends node_http_1.ServerResponse {
    /**
     * Gets the HTTP status code set on this response.
     *
     * @returns The status code, or 200 (Node's default) if none has been set. Returning 0 here made
     *   Node's implicit writeHead throw "Invalid status code: 0" for `res.end()` / `res.send()` calls
     *   that did not set a status first.
     */
    // @ts-ignore
    get statusCode() {
        return this._statusCode === undefined ? 200 : this._statusCode;
    }
    /**
     * Sets the HTTP status code after validating it; throws an Error if the code is not a valid HTTP
     * status.
     *
     * @param code HTTP status code to assign.
     */
    set statusCode(code) {
        if (!http_status_1.HttpStatus.isValidCode(code))
            throw new Error(`Invalid status code ${code}`);
        this._statusCode = code;
    }
    /**
     * Indicates whether the underlying socket should be destroyed when this response is disposed.
     *
     * @returns True if socket cleanup is enabled, otherwise false (default).
     */
    get cleanSocket() {
        if (this._cleanSocket === undefined)
            return false;
        return this._cleanSocket;
    }
    /**
     * Sets whether the socket should be cleaned up (listeners removed and destroyed) on dispose.
     *
     * @param val True to destroy the socket on dispose.
     */
    set cleanSocket(val) {
        this._cleanSocket = val;
    }
    /**
     * Indicates whether the response is still considered alive (usable) for further processing.
     *
     * `this.socket` is not checked: it is null while a pipelined request waits for its turn. Node marks
     * the response destroyed when it closes.
     *
     * @returns False once the response is closed or the client connection is gone.
     */
    get isAlive() {
        return !this.destroyed && !this.req?.socket?.destroyed;
    }
    /**
     * Gets the HTTP method of the originating request recorded on this response.
     *
     * @returns The method string, or an empty string if not set.
     */
    get method() {
        return (0, app_static_1.toString)(this._method);
    }
    /**
     * Records the HTTP method of the originating request on this response.
     *
     * @param val HTTP method name, such as GET or HEAD.
     */
    set method(val) {
        this._method = val;
    }
    /**
     * Sets the cache-control header to no-store, max-age=0 so clients do not cache the response; an
     * existing header containing must-revalidate is left untouched.
     *
     * @returns This response, for chaining.
     */
    noCache() {
        const header = this.get('cache-control');
        if (header) {
            if (header.includes('must-revalidate')) {
                return this;
            }
            this.removeHeader('cache-control');
        }
        this.setHeader('cache-control', 'no-store, max-age=0');
        return this;
    }
    /**
     * Sets the status code and optionally applies a set of headers, skipping headers whose value is null
     * or undefined.
     *
     * @param code HTTP status code to set.
     * @param headers Optional headers to set on the response.
     * @returns This response, for chaining.
     */
    status(code, headers) {
        this.statusCode = code;
        if (headers) {
            for (const name in headers) {
                const val = headers[name];
                if (val == null)
                    continue;
                this.setHeader(name, val);
            }
        }
        return this;
    }
    /**
     * Reads a response header value that has been set. Array values are returned JSON-stringified.
     *
     * @param name Name of the header to read.
     * @returns The header value as a string, or undefined if the header is not set.
     */
    get(name) {
        const val = this.getHeader(name);
        if (val) {
            if (Array.isArray(val)) {
                return JSON.stringify(val);
            }
            return (0, app_static_1.toString)(val);
        }
    }
    /**
     * Sets a response header.
     *
     * @param field Header name.
     * @param value Header value (number, string or string array).
     * @returns This response, for chaining.
     */
    set(field, value) {
        return this.setHeader(field, value), this;
    }
    /**
     * Sets the Content-Type header from a file extension using the MIME type lookup.
     *
     * @param extension File extension or type key (for example html, json) to resolve to a MIME type.
     * @returns This response, for chaining.
     */
    type(extension) {
        return this.setHeader('Content-Type', _mimeType.getMimeType(extension)), this;
    }
    /**
     * Ends the response with the given body, inferring Content-Type when not set (html for strings, text
     * for numbers/booleans, bin for Buffers, json for objects) and setting Content-Length. For 204/304
     * statuses or HEAD requests the body is omitted; throws if headers were already sent, the body is
     * undefined, or the type is unsupported.
     *
     * @param chunk Response body: string, number, boolean, Buffer or JSON-serializable object.
     */
    send(chunk) {
        if (this.headersSent) {
            throw new Error("If you use res.writeHead(), invoke res.end() instead of res.send().");
        }
        if (this.statusCode === 204 || this.statusCode === 304) {
            this.removeHeader("Content-Type");
            this.removeHeader("Content-Length");
            this.removeHeader("Transfer-Encoding");
            this.end();
            return;
        }
        if (this.method === "HEAD") {
            this.end();
            return;
        }
        switch (typeof chunk) {
            case "undefined":
                throw new Error("Response body is required.");
            case "string":
                if (!this.get("Content-Type")) {
                    this.type("html");
                }
                break;
            case "number":
            case "boolean":
                if (!this.get("Content-Type")) {
                    this.type("text");
                }
                chunk = String(chunk);
                break;
            case "object":
                if (Buffer.isBuffer(chunk)) {
                    if (!this.get("Content-Type")) {
                        this.type("bin");
                    }
                }
                else {
                    if (!this.get("Content-Type")) {
                        this.type("json");
                    }
                    chunk = JSON.stringify(chunk);
                }
                break;
            default:
                throw new TypeError(`Unsupported response body type: ${typeof chunk}.`);
        }
        this.set("Content-Length", Buffer.byteLength(chunk));
        // A string is sent as is: Node joins it with the headers into a single socket write.
        this.end(chunk);
        // pipeline(
        //     Readable.from([buffer]), this,
        //     (error) => this._onCompressionError(error)
        // );
    }
    /**
     * Sets the status code and HTML content headers (Content-Type, plus optional Content-Length and
     * Content-Encoding) without sending a body.
     *
     * @param code HTTP status code.
     * @param contentLength Optional body length in bytes for the Content-Length header.
     * @param compress Optional compression type used for the Content-Encoding header.
     * @returns This response, for chaining.
     */
    asHTML(code, contentLength, compress) {
        return this.status(code, getCommonHeader(_mimeType.getMimeType("html"), contentLength, compress)), this;
    }
    /**
     * Sets the status code and JSON content headers (Content-Type, plus optional Content-Length and
     * Content-Encoding) without sending a body.
     *
     * @param code HTTP status code.
     * @param contentLength Optional body length in bytes for the Content-Length header.
     * @param compress Optional compression type used for the Content-Encoding header.
     * @returns This response, for chaining.
     */
    asJSON(code, contentLength, compress) {
        return this.status(code, getCommonHeader(_mimeType.getMimeType('json'), contentLength, compress)), this;
    }
    /**
     * Renders the template file at the given path for the context by delegating to the template parser.
     *
     * @param ctx Request context to render into.
     * @param path Path of the template to render.
     * @param status Optional response status information.
     * @returns A Promise that resolves when rendering has completed.
     */
    render(ctx, path, status) {
        return app_template_1.Template.parse(ctx, path, status);
    }
    /**
     * Ends the response with a 302 redirect to the given URL; when forced, cache headers are first set to
     * prevent caching.
     *
     * @param url Target URL for the Location header.
     * @param force If true, disables caching of the redirect response.
     */
    redirect(url, force) {
        if (force) {
            this.noCache();
        }
        this.statusCode = 302;
        return this.status(this.statusCode, {
            'Location': url
        }).end(), void 0;
    }
    /**
     * Appends a Set-Cookie header built from the name, value and options, preserving previously set
     * cookies.
     *
     * @param name Cookie name.
     * @param val Cookie value.
     * @param options Cookie attributes such as expiry, path and flags.
     * @returns This response, for chaining.
     */
    cookie(name, val, options) {
        const existing = this.getHeader('Set-Cookie');
        // Keep cookies set earlier, whether they were stored as an array or a single string.
        const previous = Array.isArray(existing)
            ? existing
            : existing !== undefined ? [String(existing)] : [];
        this.setHeader('Set-Cookie', [...previous, createCookie(name, val, options)]);
        return this;
    }
    /**
     * Ends the response with a 500 plain-text 'Runtime Error' message if the argument is an Error. Also
     * reports true when the response is no longer alive.
     *
     * @param err Value to check; treated as an error only if it is an Error instance.
     * @returns True if the response is not alive or an error response was sent; false otherwise.
     */
    sendIfError(err) {
        if (this.headersSent || !this.isAlive)
            return true;
        if (!err || !app_util_1.Util.isError(err))
            return false;
        this.status(500, {
            'Content-Type': _mimeType.getMimeType('text')
        }).end(`Runtime Error: ${err.message}`);
        return true;
    }
    /**
     * Serializes the body to JSON and sends it as a JSON response, compressing it if requested.
     *
     * @param body Object to serialize as the JSON payload.
     * @param compress Optional compression type to apply.
     * @param next Optional callback invoked with an error if compression fails.
     */
    json(body, compress, next) {
        return this._compressData(JSON.stringify(body), "json", compress, next);
    }
    /**
     * Compresses the given data with the requested compression type and sends it with the given content
     * type.
     *
     * @param data String or Buffer to send.
     * @param contentType Content type key or MIME type of the data.
     * @param compress Optional compression type to apply.
     * @param next Optional callback invoked with an error if compression fails.
     */
    compress(data, contentType, compress, next) {
        return this._compressData(data, contentType, compress, next);
    }
    /**
     * Compresses the specified response payload when enabled and the payload
     * size exceeds the configured compression threshold.
     *
     * If compression is disabled or unnecessary, the payload is sent directly.
     *
     * Supported compression algorithms:
     * - GZIP
     * - BROTLI
     *
     * @private
     * @param {string | Buffer} data - The response payload.
     * @param {string} contentType - The MIME type or file extension used to determine the response Content-Type.
     * @param {CompressionType} [compress] - The compression algorithm to apply.
     * @param {(err: Error) => void} [next] - Invoked if compression fails.
     * @returns {void}
     * @throws {Error} Thrown if the specified compression algorithm is not supported.
     */
    _compressData(data, contentType, compress, next) {
        if (this.headersSent) {
            throw new Error("Header already flushed.");
        }
        const contentLength = Buffer.byteLength(data);
        const shouldCompress = !compress ? false : (contentLength >= COMPRESSION_THRESHOLD);
        const statusCode = this._statusCode > 0 ? this._statusCode : 200;
        if (!shouldCompress) {
            this.status(statusCode, getCommonHeader(_mimeType.getMimeType(contentType), contentLength)).end(data); // a string is joined with the headers into a single socket write
            return;
        }
        if (!(compress === 'gzip' || compress === "br")) {
            throw new Error(`This compression type "${compress}" not supported.`);
        }
        const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
        if (contentLength <= DEFAULT_MAX_MEMORY_COMPRESS_SIZE) {
            return void this._memoryCompress(buffer, contentType, compress, statusCode, next);
        }
        this.status(statusCode, getCommonHeader(_mimeType.getMimeType(contentType), null, compress));
        const compressor = compress === "gzip"
            ? _zlib.createGzip(GZIP_OPTIONS)
            : _zlib.createBrotliCompress(BROTLI_OPTIONS);
        (0, node_stream_2.pipeline)(node_stream_1.Readable.from([buffer]), compressor, this, (error) => this._onCompressionError(error, next));
    }
    /**
     * Handles errors that occur during the response compression pipeline.
     *
     * Client disconnects and premature stream closures are treated as expected
     * conditions and are silently ignored. Only unexpected compression or I/O
     * errors are reported and propagated.
     *
     * @param error The error returned by the compression pipeline, or `null` if
     *              the pipeline completed successfully.
     * @param next Optional callback invoked with the error for additional
     *             application-level handling.
     */
    _onCompressionError(error, next) {
        if (!error) {
            return;
        }
        const clientAborted = !this.isAlive ||
            error.code === "ERR_STREAM_PREMATURE_CLOSE" ||
            this.destroyed ||
            this.writableEnded;
        if (clientAborted) {
            return;
        }
        console.error('Pipeline error:', error);
        this.sendIfError(error);
        next?.(error);
    }
    /**
     * Compresses the response payload entirely in memory.
     *
     * This method is intended for relatively small payloads, allowing the
     * compressed size to be determined before sending the response so that
     * an accurate `Content-Length` header can be included.
     *
     * Supported compression algorithms:
     * - GZIP
     * - BROTLI
     *
     * @private
     * @param {Buffer} buffer - The response payload to compress.
     * @param {string} contentType - The MIME type or file extension used to determine the response `Content-Type`.
     * @param {CompressionType} [compress] - The compression algorithm to apply.
     * @param {(err: Error) => void} [next] - Optional callback invoked if compression fails.
     * @returns {void}
     */
    async _memoryCompress(buffer, contentType, compress, statusCode, next) {
        let compressed;
        let error;
        try {
            compressed = compress === 'gzip'
                ? await _gzipAsync(buffer, GZIP_OPTIONS)
                : await _brotliAsync(buffer, BROTLI_OPTIONS);
        }
        catch (ex) {
            error = ex;
        }
        this._onCompress(contentType, compressed, compress, statusCode, next, error);
    }
    /**
     * Handles the completion of a compression operation and sends the
     * compressed response to the client.
     *
     * If compression fails, the optional callback is invoked and the error
     * response is sent to the client. If the connection has already been
     * closed, no further action is taken.
     *
     * @private
     * @param {string} contentType - The MIME type or file extension used to determine the response Content-Type.
     * @param {Buffer} compressed - The compressed response payload.
     * @param {CompressionType} compress - The compression algorithm used.
     * @param {number} statusCode - The status code the response was prepared with.
     * @param {(err: Error) => void} [next] - Invoked if compression fails.
     * @param {Error} [error] - The compression error, if any.
     * @returns {void}
     */
    _onCompress(contentType, compressed, compress, statusCode, next, error) {
        if (!this.isAlive) {
            console.warn(`Connection Disconnected. Compression type: "${compress}"`);
            return;
        }
        if (error) {
            next?.(error);
            this.sendIfError(error);
            return;
        }
        this.status(statusCode, getCommonHeader(_mimeType.getMimeType(contentType), compressed.length, compress)).end(compressed);
    }
    /**
     * Releases per-request state by clearing the stored method; when cleanSocket is set (or in test mode)
     * it also removes all listeners and destroys the socket.
     */
    dispose() {
        this._method = null;
        if (this.cleanSocket || process.env.TASK_TYPE === 'TEST') {
            this.removeAllListeners();
            this.destroy();
        }
    }
}
exports.Response = Response;
/**
 * Creates a common set of HTTP response headers.
 *
 * The returned header collection always includes a `Content-Type` header and
 * optionally includes `Content-Length` and `Content-Encoding` when their
 * corresponding arguments are provided.
 *
 * @param {string} contentType
 * The MIME type to assign to the `Content-Type` header.
 *
 * @param {number} [contentLength]
 * The size of the response body in bytes. When specified, a
 * `Content-Length` header is included.
 *
 * @param {boolean} [isGzip]
 * Indicates whether the response body is gzip-compressed. When `true`,
 * a `Content-Encoding: gzip` header is included.
 *
 * @returns {OutgoingHttpHeaders}
 * A collection of HTTP response headers suitable for use with
 * `ServerResponse.writeHead()` or `ServerResponse.setHeader()`.
 */
function getCommonHeader(contentType, contentLength, compress) {
    const header = {
        'Content-Type': contentType
    };
    if (typeof (contentLength) === 'number') {
        header['Content-Length'] = contentLength;
    }
    if (compress) {
        header['Content-Encoding'] = compress;
    }
    return header;
}
/**
 * Creates the value of a `Set-Cookie` response header.
 *
 * The cookie string is constructed from the supplied name, value, and
 * configuration options. If no path is specified, the cookie defaults to
 * the root path (`/`).
 *
 * When both `expires` and `maxAge` are provided, `expires` takes precedence.
 * If only `maxAge` is specified, an expiration date is calculated relative
 * to the current time.
 *
 * Supported cookie attributes include:
 * - `Domain`
 * - `Path`
 * - `Expires`
 * - `Secure`
 * - `HttpOnly`
 * - `SameSite`
 *
 * @param {string} name
 * The cookie name.
 *
 * @param {string} val
 * The cookie value.
 *
 * @param {CookieOptions} options
 * Options that control the cookie's scope, lifetime, and security attributes.
 *
 * @returns {string}
 * A formatted `Set-Cookie` header value.
 */
function createCookie(name, val, options) {
    let str = `${name}=${val}`;
    if (options.domain)
        str += `;Domain=${options.domain}`;
    if (options.path) {
        str += `;Path=${options.path}`;
    }
    else {
        str += ';Path=/';
    }
    if (options.expires && !options.maxAge)
        str += `;Expires=${(0, app_static_1.toResponseTime)(options.expires)}`;
    if (options.maxAge && !options.expires)
        str += `;Expires=${(0, app_static_1.toResponseTime)(Date.now() + options.maxAge)}`;
    if (options.secure)
        str += '; Secure';
    if (options.httpOnly)
        str += '; HttpOnly';
    if (options.sameSite) {
        switch (options.sameSite) {
            case true:
                str += ';SameSite=Strict';
                break;
            case 'lax':
                str += ';SameSite=Lax';
                break;
            case 'strict':
                str += ';SameSite=Strict';
                break;
            case 'none':
                str += ';SameSite=None';
                break;
        }
    }
    return str;
}
//# sourceMappingURL=response.js.map