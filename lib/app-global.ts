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

// 12:47 PM 7/3/2020
// by rajib chy

declare global {
    namespace NodeJS {
        interface ProcessEnv {
            /**
             * Specifies the port on which the application server listens.
             *
             * The value is provided as a string and may require conversion
             * to a numeric port, depending on the hosting environment.
             */
            PORT?: string;

            /**
             * Specifies the application's script type.
             *
             * - `TS`: TypeScript.
             * - `JS`: JavaScript.
             */
            SCRIPT?: "TS" | 'JS';

            /**
             * Specifies the version of IISNode used by the hosting environment.
             *
             * This variable may be undefined when the application is hosted
             * outside IISNode.
             */
            IISNODE_VERSION?: string;

            /**
             * Specifies the name of the application configuration to load
             * during initialization.
             */
            APP_CONFIG_NAME?: string;

            /**
             * Specifies the default operating mode of the application.
             *
             * - `WEB`: Web application mode.
             * - `API`: API service mode.
             */
            DEFAULT_APP_MODE?: "WEB" | "API";

            /**
             * Minimum response size, in bytes, required before HTTP response
             * compression is applied.
             *
             * If omitted or invalid, the default threshold is 8 KiB (8192 bytes).
             */
            COMPRESSION_THRESHOLD?: string;

            /**
             * Maximum response payload size (in bytes) to compress entirely in memory.
             *
             * Responses larger than this value are compressed using a streaming
             * pipeline instead of allocating an in-memory compressed buffer.
             *
             * Default: `65536` (64 KiB)
             */
            DEFAULT_MAX_MEMORY_COMPRESS_SIZE?: string;

            /**
             * Specifies the default content compression algorithm for server responses.
             *
             * @remarks
             * The server negotiates the response compression using the client's
             * `Accept-Encoding` header. This value defines the server's preferred
             * algorithm when multiple supported algorithms are available.
             *
             * Can be configured using the `DEFAULT_CONTENT_COMPRESSION`
             * environment variable (`process.env.DEFAULT_CONTENT_COMPRESSION`).
             *
             * @default 'gzip'
             * @type {'gzip' | 'br' | 'zstd'}
             */
            DEFAULT_CONTENT_COMPRESSION?: 'gzip' | 'br' | 'zstd';
        }

        interface Process {
            /**
             * ```ts
             * If you build `cwserver` with `pkg`
             * please create folder to `project_root/lib/cwserver/`
             * copy `mime-types.json` and `schema.json` from node_module/cwserver
             * and please create folder to `project_root/lib/cwserver/dist/error_page`
             * copy all error page from node_module/cwserver/dist/error_page
             * ```
             * define {@see https://github.com/vercel/pkg }
             */
            pkg?: {
                mount: () => void;
                entrypoint: string;
                defaultEntrypoint: string;
                path: { resolve: () => void; }
            };
        }
    }
}

declare global {
    /**
     * `cwserver` import script/assets from local resource. If you like to use `pkg` ({@see https://github.com/vercel/pkg }) compiler, please override this method at root.
     */
    function _importLocalAssets(path: string): any;
}

if (!global._importLocalAssets) {
    global._importLocalAssets = (path: string): any => require(path);
}

/**
 * Supported HTTP response compression algorithms.
 *
 * - `"GZIP"` - Widely supported compression format offering an excellent
 *   balance between compression ratio and performance.
 * - `"BROTLI"` - Modern compression algorithm that typically produces
 *   smaller payloads than GZIP, especially for text-based content.
 * - `"ZSTD"` - Zstandard compression algorithm designed to provide high
 *   compression ratios with very fast compression and decompression speeds.
 */
export type CompressionType =
    | "gzip"
    | "br"
    | "zstd";

export { };