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

// 4:48 PM 5/3/2020
// by rajib chy
import * as _fs from 'node:fs';
import * as _path from 'node:path';
import { Encryption } from './encryption';
import { HttpCache } from './http-cache';
import { IApplication } from './server-core';
import type { ICwServer } from './server';
import type { IController } from './app-controller';
import { Util } from './app-util';
import type { IContext } from './context';
import { type IBufferArray, BufferArray } from './app-static';
import { FileInfoCacheHandler, type IFileInfoCacheHandler } from './file-info';

const _fsp = _fs.promises;

/**
 * Checks whether `target` is `root` itself or lies inside it, after resolving both paths.
 * On Windows the comparison is case-insensitive (path.relative handles this).
 *
 * @param root Directory that must contain the target.
 * @param target Path to check.
 * @returns True if target is within root.
 */
function _isInside(root: string, target: string): boolean {
    const rel = _path.relative(_path.resolve(root), _path.resolve(target));
    if (rel === '') return true;
    if (_path.isAbsolute(rel)) return false; // different drive on Windows
    return rel !== '..' && !rel.startsWith(`..${_path.sep}`);
}

enum ContentType {
    JS = 0,
    CSS = 1,
    UNKNOWN = -1
}

type BundlerFileInfo = { name: string, absolute: string, changeTime: number, isChange: boolean, iCwn: boolean };

type MemCacheInfo = {
    readonly cfileSize: number;
    readonly bundleData: Buffer;
    readonly lastChangeTime: number;
};

class Bundel {
    public static cache: Map<string, MemCacheInfo> = null;
    public static fi: IFileInfoCacheHandler = null;

    /**
     * Lazily initialises the static in-memory bundle cache and file-info cache handler. Does nothing if
     * already initialised.
     */
    public static init(): void {
        if (this.cache)
            return;

        this.cache = new Map();
        this.fi = new FileInfoCacheHandler();
    }
}

Bundel.init();

class Bundlew {

    /**
     * Maps a bundle content type to the Content-Type header value sent in the response.
     *
     * @param ctEnum Bundle content type enum value.
     * @returns The JavaScript MIME type with utf-8 charset for JS, otherwise text/css.
     */
    public static getResponseContentType(ctEnum: ContentType): string {
        if (ctEnum === ContentType.JS)
            return "application/x-javascript; charset=utf-8";
        return "text/css";
    }

    /**
     * Converts a content-type query string into the internal ContentType enum.
     *
     * @param ct MIME type string such as text/javascript or text/css (case-insensitive).
     * @returns ContentType.JS or ContentType.CSS, or ContentType.UNKNOWN for any other value.
     */
    public static getContentType(ct: string): ContentType {
        switch (ct.toLowerCase()) {
            case "text/javascript": return ContentType.JS;
            case "text/css": return ContentType.CSS;
        }
        return ContentType.UNKNOWN;
    }

    /**
     * Builds the cache file name for a bundle from its sanitised cache key and the MD5 of the file list,
     * and resolves it under the configured bundler temp path.
     *
     * @param server Server instance providing the bundler temp path configuration.
     * @param str Decrypted comma-separated list of bundle files, hashed into the file name.
     * @param ctEnum Bundle content type, selecting the .js.cache or .css.cache extension.
     * @param cacheKey Client-supplied cache key; characters illegal in file names are stripped.
     * @returns Object with memCacheKey (the cache file name, also used as the in-memory key) and cachpath (the
     *   absolute cache file path).
     */
    public static getCachePath(
        server: ICwServer, str: string, ctEnum: ContentType, cacheKey: string
    ): {
        readonly memCacheKey: string,
        readonly cachpath: string
    } {

        let fileName: string = `${cacheKey.replace(/[/\\?%*:|"<>]/g, "")}_${Encryption.toMd5(str)}`;
        if (ctEnum === ContentType.JS) {
            fileName = `${fileName}.js.cache`;
        } else {
            fileName = `${fileName}.css.cache`;
        }

        return {
            memCacheKey: fileName,
            cachpath: _path.join(server.config.bundler.tempPath, fileName)
        };
    }

    /**
     * Resolves a single bundle entry to its absolute path and modification info. Handles the '|__owner__'
     * suffix, default $root/$public prefix and $virtual paths; throws if the file does not exist or the
     * virtual path is unknown.
     *
     * @param server Server instance used to resolve virtual paths and format paths.
     * @param file Bundle entry, optionally with a '|__owner__' suffix and a $-prefixed root alias.
     * @param lchangeTime Last known change time in milliseconds; 0 or omitted forces the file to be treated as changed.
     * @returns Promise resolving to the file info: normalised name, absolute path, mtime, whether it changed since
     *   lchangeTime, and the owner flag.
     */
    private static async getFileInfoAsync(
        server: ICwServer, file: string, lchangeTime?: number
    ): Promise<BundlerFileInfo> {

        let fname: string = file;
        let iCwn: boolean = false;

        if (fname.indexOf("|") > 0) {
            const spl: string[] = fname.split("|");
            fname = spl[0];
            if (spl[1] === "__owner__") iCwn = true;
            spl.length = 0;
        }

        if (/\$/gi.test(fname) === false) {
            fname = `$root/$public/${fname}`;
        }

        let absolute: string = "";
        let allowedRoot: string = "";

        if (/\$virtual/gi.test(fname)) {

            absolute = _path.resolve(fname.replace(/\$.+?\//gi, (m) => {
                const vinfo = server.virtualInfo(`/${m.split("_")[1].replace("/", "")}`);
                if (!vinfo) throw new Error(`No virtual info found for ${fname}`);
                allowedRoot = vinfo.root;
                return `${vinfo.root}/`;
            }));

        } else {

            absolute = server.formatPath(fname, true);
            allowedRoot = server.getRoot();

        }

        // Defense in depth: never serve a file outside the application root
        // (or the matching virtual directory root), even if the file list contains `..`.
        if (!allowedRoot || !_isInside(allowedRoot, absolute)) {
            throw new Error(`Access denied\r\nPath:${absolute}\r\nName:${fname}`);
        }

        const desc = await Bundel.fi.statAsync(absolute);

        if (!desc.exists || !desc.stats)
            throw new Error(`No file found\r\nPath:${absolute}\r\nName:${fname}`);

        const changeTime = desc.stats.mtime.getTime();

        fname = fname.replace(/\$.+?\//gi, "");

        if (fname.charAt(0) !== '/') {
            fname = `/${fname}`;
        }

        return {
            name: fname,
            absolute,
            changeTime,
            isChange: lchangeTime === 0 ? true : changeTime > lchangeTime,
            iCwn
        };
    }

    /**
     * Resolves info for every file in a comma-separated bundle list in parallel. Returns an empty list
     * when a cache file exists and revalidation is disabled.
     *
     * @param server Server instance providing bundler configuration and path resolution.
     * @param str Comma-separated list of bundle files.
     * @param lastChangeTime Client's last known modification time in milliseconds, if any.
     * @param hasCacheFile Whether a cache file already exists for this bundle.
     * @returns Promise resolving to an array of file info objects, one per bundle entry (empty when revalidation is
     *   skipped).
     */
    public static async getBundleInfoAsync(
        server: ICwServer, str: string,
        lastChangeTime: number | void,
        hasCacheFile: boolean
    ): Promise<BundlerFileInfo[]> {

        if (hasCacheFile && !server.config.bundler.reValidate) {
            return [];
        }

        const lchangeTime: number = typeof (lastChangeTime) === "number" ? lastChangeTime : 0;
        const files: string[] = str.split(",");

        return await Promise.all(
            files.map(async file => await this.getFileInfoAsync(
                server, file, lchangeTime
            ))
        );
    }

    /**
     * Reads one bundle file and returns its buffers, prefixed with a file name comment. For owner files it
     * adds the copyright header and, unless the file is minified, strips comments and blank lines.
     *
     * @param ctx Request context; reading is skipped if it has been disposed.
     * @param inf Info of the file to read.
     * @param copyBuff Pre-encoded copyright text inserted before owner files.
     * @returns Promise resolving to the array of buffers for this file, or null if the context was disposed.
     */
    private static async _readFileAsync(
        ctx: IContext,
        inf: BundlerFileInfo,
        copyBuff: Buffer<ArrayBuffer>
    ): Promise<Buffer<ArrayBufferLike>[]> {

        if (ctx.isDisposed)
            return null;

        const result: Buffer[] = [];

        result.push(Buffer.from(`\r\n// ${inf.name}\r\n`));

        if (inf.iCwn === true) {

            result.push(copyBuff);

            if (!inf.name.includes(".min.")) {

                const data = await _fsp.readFile(
                    inf.absolute,
                    "utf8"
                );

                result.push(
                    Buffer.from(
                        data
                            .replace(
                                /\/\*[\s\S]*?\*\/|([^\\:]|^)\/\/.*$/gm,
                                ""
                            )
                            .replace(/^\s*$(?:\r\n?|\n)/gm, "")
                    )
                );

                return result;
            }
        }

        result.push(
            await _fsp.readFile(inf.absolute)
        );

        return result;
    }

    /**
     * Reads all bundle files in parallel and concatenates them into a single buffer array, preceded by a
     * generated header listing the files and the generation time.
     *
     * @param ctx Request context; the result is discarded if it has been disposed.
     * @param files Info of the files to include, in output order.
     * @param copyright Copyright text inserted before owner files.
     * @returns Promise resolving to the combined buffer array, or null if the context was disposed.
     */
    public static async readBufferAsync(
        ctx: IContext,
        files: BundlerFileInfo[], copyright: string
    ): Promise<IBufferArray> {

        const out: IBufferArray = new BufferArray();

        let istr: string = _getInfo();

        for (let index = 0, l = files.length; index < l; index++) {
            const inf = files[index];
            istr += `// ${index + 1}==>${inf.name}\r\n`;
        }

        istr += "// Generated on- " + new Date().toString() + "\r\n";

        out.push(Buffer.from(istr));
        const copyBuff = Buffer.from(copyright);

        const buffers = await Promise.all(files.map(
            (inf) => this._readFileAsync(ctx, inf, copyBuff)
        ));

        if (ctx.isDisposed)
            return null;

        for (const list of buffers) {
            if (list) {
                out.push(list);
            }
        }

        return out;
    }

    /**
     * Decrypts the encrypted file list from the request and strips line breaks and whitespace. Responds
     * with 404 when decryption yields an empty string.
     *
     * @param server Server instance providing the encryption service.
     * @param ctx Request context used to send the 404.
     * @param str Encrypted, URI-encoded file list from the query string.
     * @returns The cleaned comma-separated file list, or undefined if the path could not be decrypted.
     */
    private static decryptFilePath(
        server: ICwServer, ctx: IContext, str: string
    ): string | void {

        // The file list comes from the query string: accept only the authenticated
        // format, so a client cannot forge or tamper with the list of files to read.
        str = server.encryption.decryptUri(str, false);

        if (str.length === 0) {
            return ctx.next(404), void 0;
        }

        return str.replace(/\r\n/gi, "").replace(/\s+/g, "");
    }

    /**
     * Builds the bundle in memory and writes it to the response without a server-side file cache. Handles
     * 304 responses from If-Modified-Since, optional gzip compression, and forwards errors to the context.
     *
     * @param server Server instance providing configuration and encryption.
     * @param ctx Request context whose query supplies the content type (ct) and encrypted file list (g).
     * @param isGzip Whether the client accepts gzip encoding.
     */
    public static async createMemmoryAsync(
        server: ICwServer, ctx: IContext, isGzip: boolean
    ): Promise<void> {

        const ct = ctx.req.query.ct;
        const str = ctx.req.query.g;

        if (!str || !ct) {
            return ctx.next(404);
        }

        const cte = this.getContentType(ct.toString());

        if (cte === ContentType.UNKNOWN)
            return ctx.next(404);

        const desc = this.decryptFilePath(
            server, ctx, str.toString()
        );
        if (!desc)
            return;

        const cngHander = HttpCache.getChangedHeader(
            ctx.req.headers
        );

        try {

            const files = await this.getBundleInfoAsync(
                server, desc.toString(), cngHander.sinceModify, false
            );

            if (ctx.isDisposed)
                return;

            let hasChanged: boolean = true;

            if (cngHander.sinceModify) {
                hasChanged = files.some(a => a.isChange === true);
            }

            HttpCache.writeCacheHeader(ctx.res, {
                lastChangeTime: Date.now()
            }, server.config.cacheHeader);

            if (!hasChanged) {

                ctx.res.status(
                    304, { 'Content-Type': this.getResponseContentType(cte) }
                );

                return ctx.res.end(), void 0;
            }

            const buffer = await this.readBufferAsync(ctx, files, server.copyright());

            if (buffer == null || ctx.isDisposed)
                return;

            ctx.req.setSocketNoDelay(true);

            if (isGzip === false || !server.config.bundler.compress) {

                ctx.res.status(200, {
                    'Content-Type': this.getResponseContentType(cte),
                    'Content-Length': buffer.length
                });

                return ctx.res.end(buffer.data), buffer.dispose();
            }

            return ctx.res.compress(
                buffer.data, cte === ContentType.JS ? "js" : 'css', "gzip"
            );

        } catch (ex: any) {
            ctx.transferError(ex);
        }
    }

    /**
     * Sends a cached bundle from memory, replying 304 when the ETag or Last-Modified validators match.
     * Otherwise writes cache headers and the (gzip-compressed when enabled) data with an x-served-from
     * header of mem-cache.
     *
     * @param ctx Request context to respond to.
     * @param cte Bundle content type.
     * @param dataInfo Cached bundle data, size and last change time.
     */
    private static _sendFromMemCache(
        ctx: IContext, cte: ContentType, dataInfo: MemCacheInfo
    ): void {

        const etag = dataInfo.cfileSize !== 0 ? HttpCache.getEtag(
            dataInfo.lastChangeTime, dataInfo.cfileSize
        ) : undefined;

        const cngHander = HttpCache.getChangedHeader(
            ctx.req.headers
        );

        ctx.res.setHeader('x-served-from', 'mem-cache');

        if (cngHander.etag || cngHander.sinceModify) {

            let exit: boolean = false;

            if (etag && cngHander.etag) {

                if (cngHander.etag === etag) {

                    HttpCache.writeCacheHeader(
                        ctx.res, {}, ctx.server.config.cacheHeader
                    );

                    ctx.res.status(
                        304, { 'Content-Type': this.getResponseContentType(cte) }
                    ).send();

                    return;
                }

                exit = true;
            }

            if (cngHander.sinceModify && !exit) {

                HttpCache.writeCacheHeader(
                    ctx.res, {}, ctx.server.config.cacheHeader
                );

                ctx.res.status(
                    304, { 'Content-Type': this.getResponseContentType(cte) }
                ).send();

                return;
            }
        }

        HttpCache.writeCacheHeader(ctx.res, {
            lastChangeTime: dataInfo.lastChangeTime,
            etag: HttpCache.getEtag(dataInfo.lastChangeTime, dataInfo.cfileSize)
        }, ctx.server.config.cacheHeader);

        ctx.res.status(200, {
            'Content-Type': this.getResponseContentType(cte),
            'Content-Length': dataInfo.cfileSize
        });

        if (ctx.server.config.bundler.compress) {
            ctx.res.setHeader('Content-Encoding', 'gzip');
        }

        return ctx.res.end(dataInfo.bundleData), ctx.next(200);
    }

    /**
     * Loads a bundle cache file into the in-memory cache unless an entry for the key already exists.
     *
     * @param cacheKey Key under which the bundle is stored in memory.
     * @param cachePath Path of the cache file to read.
     * @param lastChangeTime Modification time stored with the cache entry.
     * @param size Cache file size in bytes stored with the entry.
     */
    private static async _holdCacheAsync(
        cacheKey: string, cachePath: string,
        lastChangeTime: number, size: number
    ): Promise<void> {

        if (Bundel.cache.has(cacheKey))
            return;

        const data = await _fsp.readFile(cachePath);

        Bundel.cache.set(cacheKey, {
            lastChangeTime,
            cfileSize: size,
            bundleData: data
        });
    }

    /**
     * Serves a bundle using the on-disk (and optionally in-memory) cache. Builds and writes the cache file
     * when missing or changed, handles ETag/304 validation, serves gzip data, and forwards errors to the
     * context.
     *
     * @param server Server instance providing configuration and encryption.
     * @param ctx Request context whose query supplies the cache key (ck), content type (ct) and encrypted file list
     *   (g).
     */
    public static async createServerFileCacheAsync(
        server: ICwServer, ctx: IContext
    ): Promise<void> {

        const cacheKey = ctx.req.query.ck;
        const ct = ctx.req.query.ct;
        const str = ctx.req.query.g;

        if (!str || !cacheKey || !ct) {
            return ctx.next(404);
        }

        const cte = this.getContentType(ct.toString());

        if (cte === ContentType.UNKNOWN)
            return ctx.next(404);

        const desc = this.decryptFilePath(
            server, ctx, str.toString()
        );

        if (!desc)
            return;

        const useFullOptimization = server.config.useFullOptimization;

        const { cachpath, memCacheKey } = this.getCachePath(
            server, desc.toString(), cte, cacheKey.toString()
        );

        if (useFullOptimization && Bundel.cache.has(memCacheKey)) {
            return this._sendFromMemCache(
                ctx, cte, Bundel.cache.get(memCacheKey)
            );
        }

        const cngHander = HttpCache.getChangedHeader(ctx.req.headers);

        try {

            const fdesc = await Bundel.fi.statAsync(cachpath);
            if (ctx.isDisposed)
                return;

            let lastChangeTime: number = 0, cfileSize: number = 0;

            if (fdesc.exists && fdesc.stats) {
                cfileSize = fdesc.stats.size;
                lastChangeTime = fdesc.stats.mtime.getTime();
            }

            const files = await this.getBundleInfoAsync(
                server, desc.toString(), lastChangeTime, fdesc.exists
            );

            if (ctx.isDisposed)
                return;

            let hasChanged: boolean = true;

            if (fdesc.exists) {
                hasChanged = files.some(a => a.isChange === true);
            }

            const etag = cfileSize !== 0 ? HttpCache.getEtag(lastChangeTime, cfileSize) : undefined;

            if (!hasChanged && fdesc.exists && (cngHander.etag || cngHander.sinceModify)) {

                let exit: boolean = false;

                if (etag && cngHander.etag) {

                    if (cngHander.etag === etag) {
                        HttpCache.writeCacheHeader(ctx.res, {}, server.config.cacheHeader);
                        ctx.res.status(304, { 'Content-Type': this.getResponseContentType(cte) }).send();
                        return ctx.next(304);
                    }

                    exit = true;
                }

                if (cngHander.sinceModify && !exit) {
                    HttpCache.writeCacheHeader(ctx.res, {}, server.config.cacheHeader);
                    ctx.res.status(304, { 'Content-Type': this.getResponseContentType(cte) }).send();
                    return ctx.next(304);
                }
            }

            if (!hasChanged && fdesc.exists) {

                HttpCache.writeCacheHeader(ctx.res, {
                    lastChangeTime,
                    etag: HttpCache.getEtag(lastChangeTime, cfileSize)
                }, server.config.cacheHeader);

                ctx.res.status(200, {
                    'Content-Type': this.getResponseContentType(cte),
                    'Content-Length': cfileSize,
                    'x-served-from': 'file-cache'
                });

                if (server.config.bundler.compress) {
                    ctx.res.setHeader('Content-Encoding', 'gzip');
                }

                await Util.pipeOutputStreamAsync(cachpath, ctx);

                if (useFullOptimization) {

                    await this._holdCacheAsync(
                        memCacheKey, cachpath, lastChangeTime, cfileSize
                    );

                }

                return;
            }

            const buffer = await this.readBufferAsync(
                ctx, files, server.copyright()
            );

            if (buffer === null || ctx.isDisposed)
                return;

            if (!server.config.bundler.compress) {

                await _fsp.writeFile(cachpath, buffer.data);
                if (ctx.isDisposed)
                    return;

                const cdesc = await Bundel.fi.statAsync(cachpath, true);
                if (ctx.isDisposed)
                    return;

                if (!cdesc.stats)
                    return ctx.next(404);

                lastChangeTime = cdesc.stats.mtime.getTime();

                HttpCache.writeCacheHeader(ctx.res, {
                    lastChangeTime,
                    etag: HttpCache.getEtag(lastChangeTime, cdesc.stats.size)
                }, server.config.cacheHeader);

                ctx.res.status(200, {
                    'Content-Type': this.getResponseContentType(cte),
                    'Content-Length': buffer.length
                });

                if (useFullOptimization) {
                    Bundel.cache.set(memCacheKey, {
                        lastChangeTime,
                        cfileSize: cdesc.stats.size,
                        bundleData: buffer.data
                    });
                }

                ctx.res.end(buffer.data);
                buffer.dispose();
                return;
            }

            try {

                await Util.compressAsync(
                    buffer.data, cachpath
                );

            } catch (ex: any) {
                return ctx.transferError(ex);
            }

            if (ctx.isDisposed)
                return;

            const edesc = await Bundel.fi.statAsync(cachpath, true);
            if (ctx.isDisposed)
                return;

            if (!edesc.stats)
                return ctx.next(404);

            lastChangeTime = edesc.stats.mtime.getTime();

            HttpCache.writeCacheHeader(ctx.res, {
                lastChangeTime,
                etag: HttpCache.getEtag(lastChangeTime, edesc.stats.size)
            }, server.config.cacheHeader);

            ctx.res.status(200, {
                'Content-Type': this.getResponseContentType(cte),
                'Content-Encoding': 'gzip',
                'Content-Length': edesc.stats.size
            });

            await Util.pipeOutputStreamAsync(
                cachpath, ctx
            );

            if (useFullOptimization) {
                await this._holdCacheAsync(
                    memCacheKey,
                    cachpath,
                    lastChangeTime,
                    edesc.stats.size
                );
            }

        } catch (ex: any) {
            ctx.transferError(ex);
        }
    }
}
// tslint:disable-next-line: variable-name
export const __moduleName: string = "Bundler";

export class Bundler {

    /**
     * Registers the bundler route on the controller. Requests are served via the in-memory builder when
     * gzip is unsupported or file caching is disabled, otherwise via the file cache.
     *
     * @param app Application instance (unused).
     * @param controller Controller on which the bundler GET route is registered.
     * @param server Server instance providing the bundler configuration.
     */
    public static Init(
        app: IApplication,
        controller: IController,
        server: ICwServer
    ): void {

        controller.get(server.config.bundler.route, async (ctx: IContext) => {

            const isGzip = HttpCache.isAcceptedEncoding(ctx.req.headers, "gzip");

            if (!isGzip || server.config.bundler.fileCache === false) {
                await Bundlew.createMemmoryAsync(server, ctx, isGzip);
            } else {
                await Bundlew.createServerFileCacheAsync(server, ctx);
            }

        });
    }
}

/**
 * Returns the fixed comment header placed at the top of generated bundles.
 *
 * @returns The header text with copyright and file list introduction.
 */
function _getInfo(): string {
    return '// Cw "Combiner"\r\n// Copyright (c) 2022 FSys Tech Ltd.\r\n// Email: mssclang@outlook.com\r\n\r\n// This "Combiner" contains the following files:\r\n';
}