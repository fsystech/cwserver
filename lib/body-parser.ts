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

// 11:17 PM 5/5/2020
// by rajib chy

import { deprecate, TextDecoder } from 'node:util';
import * as _fs from 'node:fs';
import * as _path from 'node:path';
import { Dicer, PartStream } from './dicer';
import os from 'node:os';
import destroy from 'destroy';
import type { IRequest } from './request';
import { toNumber, toString, type IDispose, type ErrorHandler } from './app-static';
import { Util } from './app-util';
import * as fsw from './fsw';

/**
 * Turns a client-supplied upload file name into a safe single path segment.
 *
 * The name is attacker controlled: it may contain `../`, `..\`, absolute paths, drive letters,
 * control characters or characters that are invalid on Windows. Only the final name component is
 * kept and unsafe characters are replaced, so the result can never escape the target directory.
 *
 * @param fileName Original file name from the multipart header.
 * @returns A safe file name (never empty, at most 200 characters).
 */
function _safeFileName(fileName: string): string {
    // Treat both separators as separators regardless of platform, then keep the last segment.
    const base = toString(fileName).split(/[\\/]/).pop() || '';

    const cleaned = base
        // control characters and characters invalid on Windows
        .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_')
        // trailing dots/spaces are silently stripped by Windows
        .replace(/[. ]+$/, '')
        .slice(-200);

    if (cleaned.length === 0 || cleaned === '.' || cleaned === '..') {
        return 'file';
    }

    return cleaned;
}
import { type IPostedFileInfo } from './posted-file-info';
import { DataParser, type IDataParser } from './data-parser';
import { normalizeFormPayload } from './form-sanitize';

export type UploadFileInfo = {
    contentType: string;
    name: string;
    fileName: string;
    contentDisposition: string;
    tempPath: string | undefined
};

export type FileInfo = {
    contentDisposition: string;
    name: string;
    fileName: string;
    contentType: string;
};

export interface IBodyParser extends IDispose {
    /** If you return true, this file will be skip */
    skipFile?: (fileInfo: IPostedFileInfo) => boolean;

    /**
     * Checks whether the request content type is application/x-www-form-urlencoded.
     *
     * @returns True if the body is URL-encoded.
     */
    isUrlEncoded(): boolean;

    /**
     * Checks whether the request content type is JSON.
     *
     * @returns True if the body is application/json.
     */
    isAppJson(): boolean;

    /**
     * Checks whether the request content type is multipart.
     *
     * @returns True if the body is multipart form data.
     */
    isMultipart(): boolean;

    /**
     * Checks whether the request content type is raw text.
     *
     * @returns True if the body is raw text data.
     */
    isRawData(): boolean;

    /**
     * Checks whether the request has a positive content length and a supported content type.
     *
     * @returns True if the request body can be parsed.
     */
    isValidRequest(): boolean;

    /**
     * Asynchronously moves all uploaded files into the given directory, creating it if needed. Each file
     * is saved under a UUID-prefixed copy of its original name, in parallel.
     *
     * @param outdir Destination directory path for the uploaded files.
     * @returns A Promise that resolves once every file has been saved, and rejects on validation or file-system
     *   errors.
     */
    saveAsSync(outdir: string): void;

    /**
     * Asynchronously moves all uploaded files into the given directory, creating it if needed. Each file
     * is saved under a UUID-prefixed copy of its original name, in parallel.
     *
     * @param outdir Destination directory path for the uploaded files.
     * @returns A Promise that resolves once every file has been saved, and rejects on validation or file-system
     *   errors.
     */
    saveAsAsync(outdir: string): Promise<void>;

    /**
     * Sets the maximum allowed body size for URL-encoded, JSON and raw text requests. Throws an Error if
     * the value is not between 1 and the 20 MB default limit.
     *
     * @param length Maximum buffer length in bytes.
     * @returns This parser instance, for chaining.
     */
    setMaxBuffLength(length: number): IBodyParser;

    /**
     * Sets the maximum allowed size of a whole multipart request (all files and fields together, as
     * given by content-length and counted while reading). Defaults to 100 MB. Throws an Error if the value
     * is not a positive finite number.
     *
     * @param length Maximum multipart body size in bytes.
     * @returns This parser instance, for chaining.
     */
    setMaxUploadSize(length: number): IBodyParser;

    /**
     * Sets the maximum allowed size of one uploaded file. By default only the multipart request limit
     * applies. Throws an Error if the value is not a positive finite number.
     *
     * @param length Maximum file size in bytes.
     * @returns This parser instance, for chaining.
     */
    setMaxFileSize(length: number): IBodyParser;

    /**
     * Callback-style wrapper around saveAsAsync that saves all uploaded files to a directory.
     *
     * @param outdir Destination directory path for the uploaded files.
     * @param next Callback invoked with null after all files are saved.
     * @param errorHandler Handler called with the error and the next callback when saving fails.
     */
    saveAs(
        outdir: string,
        next: (err: Error | NodeJS.ErrnoException | null) => void,
        errorHandler: ErrorHandler
    ): void;

    /**
     * Returns metadata for every uploaded file in a multipart request. Throws if the parser state is
     * invalid or the request is not multipart.
     *
     * @returns An array of objects with content type, field name, file name, content disposition and temp path for
     *   each file.
     */
    getUploadFileInfo(): UploadFileInfo[];

    /**
     * Synchronously invokes a callback for each uploaded file. Throws if the parser state is invalid or
     * the request is not multipart.
     *
     * @param next Callback called once per uploaded file.
     */
    getFilesSync(next: (file: IPostedFileInfo) => void): void;

    /**
     * Iterates the uploaded files sequentially, advancing to the next file when the callback calls done.
     * The callback is called with no arguments once all files have been visited.
     *
     * @param next Callback receiving each file and a done function to move on, or no arguments at the end.
     */
    getFiles(next: (file?: IPostedFileInfo, done?: () => void) => void): void;
    /**
     * Parses the request body and returns its data as a JSON-compatible object.
     *
     * - JSON bodies are parsed directly from the raw request data.
     * - URL-encoded and multipart bodies are decoded and merged into a single object.
     * - Raw text bodies are not supported and cause an exception.
     *
     * When normalization is enabled, the resulting object is processed by
     * {@link normalizeFormPayload} to remove potentially unsafe top-level
     * property keys and convert values into transport-compatible representations.
     *
     * @param normalize Whether to normalize the parsed request payload.
     * Defaults to `false`.
     * @returns An object containing the parsed request data.
     * @throws {Error} If the request is invalid or the body contains raw text.
     */
    getJson(normalize?: boolean): Record<string, any>;

    /**
     * Returns the raw request body as a string. Throws if the parser state is invalid or the body is not
     * fully read.
     *
     * @returns The raw body text, including any multipart fields appended as key=value pairs.
     */
    getData(): string;

    /** @deprecated Use {@link parseAsync} */
    parse(onReadEnd: (err?: Error) => void): void;

    /**
     * Reads the request body. Resolves when the whole body has been read
     * and rejects on a read/parse error or when the client disconnects.
     */
    parseAsync(): Promise<void>;

    /**
     * Invokes an async callback for every uploaded file concurrently and waits for all of them to finish.
     * Throws if the parser state is invalid or the request is not multipart.
     *
     * @param next Async callback called once per uploaded file.
     * @returns A Promise that resolves after all callbacks complete, or rejects if one fails.
     */
    getFilesAsync(
        next: (file: IPostedFileInfo) => Promise<void>
    ): Promise<void>;
}

const incomingContentType: {
    APP_JSON: string;
    MULTIPART: string;
    RAW_TEXT: string;
    URL_ENCODE: string;
} = {
    APP_JSON: "application/json",
    MULTIPART: "multipart/form-data",
    RAW_TEXT: "text/plain",
    URL_ENCODE: "application/x-www-form-urlencoded"
};

enum ContentType {
    URL_ENCODE = 1,
    APP_JSON = 2,
    MULTIPART = 3,
    RAW_TEXT = 4,
    UNKNOWN = -1
}

const RE_BOUNDARY: RegExp = /^multipart\/.+?(?:; boundary=(?:(?:"(.+)")|(?:([^\s]+))))$/i;

/**
 * Parses a URL-encoded request body buffer into a flat key/value object, decoding keys and values.
 * Pairs with an empty value are skipped.
 *
 * URLSearchParams already does the whole application/x-www-form-urlencoded decoding (`+` to space and
 * percent-escapes, malformed escapes kept as-is), so its keys and values are used exactly once-decoded.
 *
 * @param buff Buffer holding the application/x-www-form-urlencoded body, decoded as UTF-8.
 * @returns An object mapping each decoded key to its decoded non-empty value.
 */
export function decodeBodyBuffer(buff: Buffer): Record<string, string> {
    const outObj: Record<string, string> = {};
    const decoder: TextDecoder = new TextDecoder('utf-8');
    const params = new URLSearchParams(decoder.decode(buff));
    for (const [key, value] of params.entries()) {
        if (!value) {
            // &p=10&a
            continue;
        }
        outObj[key] = value;
    }
    return outObj;
}

const MaxBuffLength: number = 1024 * 1024 * 20; // (20mb)
const MaxUploadSize: number = 1024 * 1024 * 100; // (100mb)

/**
 * Checks that a size limit is a positive finite number. Throws an Error otherwise.
 *
 * @param length The limit to check.
 * @param name Name of the limit, for the error message.
 */
function assertLimit(length: number, name: string): void {
    if (typeof length !== "number" || !Number.isFinite(length) || length <= 0)
        throw new Error(`${name} should be a positive number of bytes`);
}

class BodyParser implements IBodyParser {
    private _contentType: string;
    private _contentTypeEnum: ContentType;
    private _contentLength: number;
    private _parser: IDataParser;
    private _req: IRequest;
    private _isReadEnd: boolean;
    private _isDisposed: boolean;
    private _part: number[];
    private _multipartParser?: Dicer;
    private _maxBuffLength: number;
    private _maxUploadSize: number = MaxUploadSize;
    private _maxFileSize: number = 0; // 0 = only the upload limit applies
    private _partListener?: (stream: PartStream) => void;
    public skipFile?: (fileInfo: IPostedFileInfo) => boolean;
    /**
     * Creates a body parser for a request, detecting the content type (multipart, URL-encoded, JSON or raw
     * text) from the content-type header and reading the content-length. Unsupported content types leave
     * the parser in an invalid state.
     *
     * @param req The incoming request whose headers and stream are used.
     * @param tempDir Directory used to store uploaded files temporarily; defaults to the OS temp directory.
     */
    constructor(
        req: IRequest,
        tempDir?: string
    ) {
        this._isDisposed = false; this._part = []; this._maxBuffLength = MaxBuffLength;
        this._contentType = toString(req.get("content-type"));
        this._contentLength = toNumber(req.get("content-length"));

        if (this._contentType.indexOf(incomingContentType.MULTIPART) > -1) {
            this._contentTypeEnum = ContentType.MULTIPART;
        } else if (this._contentType.indexOf(incomingContentType.URL_ENCODE) > -1) {
            this._contentTypeEnum = ContentType.URL_ENCODE;
        } else if (this._contentType.indexOf(incomingContentType.APP_JSON) > -1) {
            this._contentTypeEnum = ContentType.APP_JSON;
        } else if (this._contentType.indexOf(incomingContentType.RAW_TEXT) > -1) {
            this._contentTypeEnum = ContentType.RAW_TEXT;
        } else {
            this._contentTypeEnum = ContentType.UNKNOWN;
        }

        if (this._contentTypeEnum !== ContentType.UNKNOWN) {
            this._parser = new DataParser(tempDir || os.tmpdir());
            this._req = req;
        } else {
            this._parser = Object.create(null);
            this._req = Object.create(null);
        }

        this._isReadEnd = false;
    }

    /**
     * Sets the maximum allowed body size for URL-encoded, JSON and raw text requests. Throws an Error if
     * the value is not between 1 and the 20 MB default limit.
     *
     * @param length Maximum buffer length in bytes.
     * @returns This parser instance, for chaining.
     */
    public setMaxBuffLength(length: number): IBodyParser {
        assertLimit(length, "Max buff length");

        if (length > MaxBuffLength)
            throw new Error(`Max buff length should be between ${MaxBuffLength} and non zero`);

        this._maxBuffLength = length;
        return this;
    }

    /**
     * Sets the maximum allowed size of a whole multipart request. Throws an Error if the value is not a
     * positive finite number.
     *
     * @param length Maximum multipart body size in bytes.
     * @returns This parser instance, for chaining.
     */
    public setMaxUploadSize(length: number): IBodyParser {
        assertLimit(length, "Max upload size");
        this._maxUploadSize = length;
        return this;
    }

    /**
     * Sets the maximum allowed size of one uploaded file. Throws an Error if the value is not a positive
     * finite number.
     *
     * @param length Maximum file size in bytes.
     * @returns This parser instance, for chaining.
     */
    public setMaxFileSize(length: number): IBodyParser {
        assertLimit(length, "Max file size");
        this._maxFileSize = length;
        return this;
    }

    /**
     * Checks whether the request content type is application/x-www-form-urlencoded.
     *
     * @returns True if the body is URL-encoded.
     */
    public isUrlEncoded(): boolean {
        return this._contentTypeEnum === ContentType.URL_ENCODE;
    }

    /**
     * Checks whether the request content type is JSON.
     *
     * @returns True if the body is application/json.
     */
    public isAppJson(): boolean {
        return this._contentTypeEnum === ContentType.APP_JSON;
    }

    /**
     * Checks whether the request content type is multipart.
     *
     * @returns True if the body is multipart form data.
     */
    public isMultipart(): boolean {
        return this._contentTypeEnum === ContentType.MULTIPART;
    }

    /**
     * Checks whether the request content type is raw text.
     *
     * @returns True if the body is raw text data.
     */
    public isRawData(): boolean {
        return this._contentTypeEnum === ContentType.RAW_TEXT;
    }

    /**
     * Checks whether the request has a positive content length and a supported content type.
     *
     * @returns True if the request body can be parsed.
     */
    public isValidRequest(): boolean {
        return this._contentLength > 0 && this._contentTypeEnum !== ContentType.UNKNOWN;
    }

    /**
     * Verifies the parser is ready to expose parsed data. Throws an Error if the parser is disposed, the
     * request is invalid, the body has not finished reading, or multipart is required but the request is
     * not multipart.
     *
     * @param isMultipart Whether the request must be multipart form data.
     */
    private validate(isMultipart: boolean): void {
        if (this._isDisposed)
            throw new Error("BodyParser is disposed state");

        if (!this.isValidRequest())
            throw new Error("Invalid request defiend....");

        if (!this._isReadEnd)
            throw new Error("Data did not read finished yet...");

        if (isMultipart && this._contentTypeEnum !== ContentType.MULTIPART) {
            throw new Error("Multipart form data required....");
        }
    }

    /**
     * Synchronously moves all uploaded files into the given directory, creating it if needed. Each file is
     * saved under a UUID-prefixed copy of its original name; throws if the parser state is invalid or the
     * directory cannot be created.
     *
     * @param outdir Destination directory path for the uploaded files.
     */
    public saveAsSync(outdir: string): void {
        this.validate(true);

        if (!fsw.mkdirSync(outdir))
            throw new Error(`Invalid outdir dir ${outdir}`);

        return this._parser.files.forEach(pf => {
            return pf.saveAsSync(_path.resolve(outdir, `${Util.UUID()}_${_safeFileName(pf.getFileName())}`));
        });
    }

    /**
     * Asynchronously moves all uploaded files into the given directory, creating it if needed. Each file
     * is saved under a UUID-prefixed copy of its original name, in parallel.
     *
     * @param outdir Destination directory path for the uploaded files.
     * @returns A Promise that resolves once every file has been saved, and rejects on validation or file-system
     *   errors.
     */
    public async saveAsAsync(outdir: string): Promise<void> {
        this.validate(true);

        await fsw.mkdirAsyncx(outdir);

        await Promise.all(this._parser.files.map(
            pf => pf.saveAsAsync(_path.resolve(outdir, `${Util.UUID()}_${_safeFileName(pf.getFileName())}`))
        ));
    }

    /**
     * Callback-style wrapper around saveAsAsync that saves all uploaded files to a directory.
     *
     * @param outdir Destination directory path for the uploaded files.
     * @param next Callback invoked with null after all files are saved.
     * @param errorHandler Handler called with the error and the next callback when saving fails.
     */
    public saveAs(
        outdir: string,
        next: (err?: Error | NodeJS.ErrnoException) => void,
        errorHandler: ErrorHandler
    ): void {

        this.saveAsAsync(outdir).then(
            () => next(null)
        ).catch(
            ex => errorHandler(ex, next)
        );
    }

    /**
     * Returns metadata for every uploaded file in a multipart request. Throws if the parser state is
     * invalid or the request is not multipart.
     *
     * @returns An array of objects with content type, field name, file name, content disposition and temp path for
     *   each file.
     */
    public getUploadFileInfo(): UploadFileInfo[] {
        this.validate(true);

        return this._parser.files.map<UploadFileInfo>(file => ({
            contentType: file.getContentType(),
            name: file.getName(),
            fileName: file.getFileName(),
            contentDisposition: file.getContentDisposition(),
            tempPath: file.getTempPath()
        }));
    }

    /**
     * Synchronously invokes a callback for each uploaded file. Throws if the parser state is invalid or
     * the request is not multipart.
     *
     * @param next Callback called once per uploaded file.
     */
    public getFilesSync(next: (file: IPostedFileInfo) => void): void {

        this.validate(true);

        const files = this._parser.files;

        for (const file of files) {
            next(file);
        }
    }

    /**
     * Invokes an async callback for every uploaded file concurrently and waits for all of them to finish.
     * Throws if the parser state is invalid or the request is not multipart.
     *
     * @param next Async callback called once per uploaded file.
     * @returns A Promise that resolves after all callbacks complete, or rejects if one fails.
     */
    public async getFilesAsync(
        next: (file: IPostedFileInfo) => Promise<void>
    ): Promise<void> {

        this.validate(true);

        const files = this._parser.files;

        if (files.length === 0)
            return;

        const promises: Array<Promise<void>> = [];

        for (const file of files) {
            promises.push(next(file));
        }

        await Promise.all(promises);
    }

    /**
     * Iterates the uploaded files sequentially, advancing to the next file when the callback calls done.
     * The callback is called with no arguments once all files have been visited.
     *
     * @param next Callback receiving each file and a done function to move on, or no arguments at the end.
     */
    public getFiles(next: (file?: IPostedFileInfo, done?: () => void) => void): void {
        this.validate(true);

        let index: number = -1;

        /**
         * Advances to the next uploaded file and passes it, with a continuation, to the callback; calls the
         * callback without arguments when no files remain.
         */
        const forward = (): void => {
            index++;

            const pf = this._parser.files[index];
            if (!pf) return next();

            return next(pf, () => {
                return forward();
            });
        };

        return forward();
    }

    /**
     * Parses the request body and returns its data as a JSON-compatible object.
     *
     * - JSON bodies are parsed directly from the raw request data.
     * - URL-encoded and multipart bodies are decoded and merged into a single object.
     * - Raw text bodies are not supported and cause an exception.
     *
     * When normalization is enabled, the resulting object is processed by
     * {@link normalizeFormPayload} to remove potentially unsafe top-level
     * property keys and convert values into transport-compatible representations.
     *
     * @param normalize Whether to normalize the parsed request payload.
     * Defaults to `false`.
     * @returns An object containing the parsed request data.
     * @throws {Error} If the request is invalid or the body contains raw text.
     */
    public getJson(normalize = false): Record<string, any> {
        this.isValidRequest();

        if (this._contentTypeEnum === ContentType.APP_JSON) {
            const data = Util.JSON.parse(this._parser.getRawData());

            if (normalize) {
                return normalizeFormPayload(data);
            }

            return data;
        }

        if (this._contentTypeEnum === ContentType.RAW_TEXT) {
            throw new Error("Raw text request bodies cannot be converted to JSON.");
        }

        const outObj = decodeBodyBuffer(
            this._parser.body
        );

        // Multipart fields are stored URL-encoded (for getData()); hand them back decoded.
        for (const [key, value] of Object.entries(this._parser.getMultipartBody())) {
            outObj[key] = decodeURIComponent(value);
        }

        if (normalize) {
            return normalizeFormPayload(outObj);
        }

        return outObj;
    }

    /**
     * Returns the raw request body as a string. Throws if the parser state is invalid or the body is not
     * fully read.
     *
     * @returns The raw body text, including any multipart fields appended as key=value pairs.
     */
    public getData(): string {
        this.validate(false);
        return this._parser.getRawData();
    }

    /**
     * Reads the request body. Resolves when the whole body has been read
     * and rejects on a read/parse error or when the client disconnects.
     */
    public parseAsync(): Promise<void> {
        return new Promise<void>((resolve, reject) => {

            this._read((err?: Error): void => {
                err ? reject(err) : resolve();
            });

        });
    }

    /** @deprecated Use {@link parseAsync} */
    public parse(onReadEnd: (err?: Error) => void): void {
        this.parseAsync().then(
            () => onReadEnd(),
            (err: Error) => onReadEnd(err)
        );
    }

    /**
     * Completes reading when the body has ended and no parts are pending, reporting any parser error or
     * success to the callback.
     *
     * @param onReadEnd Callback invoked with an Error on failure or with no arguments on success.
     */
    private tryFinish(onReadEnd: (err?: Error) => void): void {
        if (!this._isReadEnd || this._part.length > 0)
            return void 0;

        const error: string | void = this._parser.getError();

        if (error)
            return onReadEnd(new Error(error));

        return onReadEnd();
    }

    /**
     * Discards a multipart part by resuming its stream.
     *
     * @param stream The part stream to drain.
     */
    private skipPart(stream: PartStream): void {
        stream.resume();
    }

    /**
     * Creates the handler for multipart 'part' events. It tracks pending parts, delegates each to the data
     * parser and, on forced exit, stops further parts and finishes.
     *
     * @param onReadEnd Callback invoked when reading finishes or fails.
     * @returns A function that processes one part stream.
     */
    private onPart(onReadEnd: (err?: Error) => void): (stream: PartStream) => void {
        return (stream: PartStream): void => {

            this._part.push(1);

            this._parser.onPart(stream, (forceExit: boolean): void => {

                if (forceExit) {

                    this._part.length = 0;
                    this.skipPart(stream);

                    // Remove the listener that was actually registered (not the factory), so the
                    // parts that follow are drained instead of still being written to disk.
                    if (this._multipartParser && this._partListener) {

                        this._multipartParser.removeListener(
                            'part', this._partListener
                        );

                        this._partListener = undefined;

                        this._multipartParser.on(
                            "part", this.skipPart
                        );
                    }

                } else {
                    this._part.shift();
                }

                return this.tryFinish(onReadEnd);

            }, this.skipFile);
        };
    }

    /**
     * Creates a handler for stream close or error events that marks reading as finished and reports the
     * result. A close before the body completed is reported as a client disconnect.
     *
     * @param ev The event type being handled, close or error.
     * @param onReadEnd Callback invoked with the resulting error, if any.
     * @returns A function that receives the optional error and finishes reading.
     */
    private finalEvent(ev: "close" | "error", onReadEnd: (err?: Error) => void): (err?: Error) => void {
        return (err?: Error) => {
            if (ev === "close") {
                if (this._isReadEnd) return;
                err = new Error("CLIENET_DISCONNECTED");
            }
            this._isReadEnd = true;
            this._part.length = 0;
            return onReadEnd(err);
        };
    }

    /**
     * Starts reading the request body. For JSON, URL-encoded and raw text it buffers data events; for
     * multipart it pipes the request into a Dicer parser. Reports errors for disposed or invalid state,
     * oversized bodies and a bad content-type boundary.
     *
     * @param onReadEnd Callback invoked with an Error on failure or with no arguments when reading completes.
     */
    private _read(callback: (err?: Error) => void): void {
        // Several sources (finish, error, close, a size overflow) can end the read; report only the first.
        let reported: boolean = false;
        const onReadEnd = (err?: Error): void => {
            if (reported) return;
            reported = true;
            return callback(err);
        };

        if (this._isDisposed)
            return onReadEnd(new Error("BodyParser is disposed state"));

        if (!this.isValidRequest()) {
            return process.nextTick(() => onReadEnd(
                new Error("Invalid request defiend....")
            ));
        }

        const isBuffered: boolean =
            this._contentTypeEnum === ContentType.APP_JSON ||
            this._contentTypeEnum === ContentType.URL_ENCODE ||
            this._contentTypeEnum === ContentType.RAW_TEXT;

        // Buffered bodies live in memory, multipart bodies go to disk: each has its own limit.
        const maxLength: number = isBuffered ? this._maxBuffLength : this._maxUploadSize;

        if (this._contentLength > maxLength) {
            return process.nextTick(() => onReadEnd(
                new Error(isBuffered
                    ? `Max buff length max:${maxLength} > req:${this._contentLength} exceed for contentent type ${this._contentType}`
                    : `Max upload size max:${maxLength} > req:${this._contentLength} exceed for contentent type ${this._contentType}`)
            ));
        }

        // content-length was checked above; also count the bytes really received, in case a request
        // stream delivers more than it announced.
        let received: number = 0;
        const overflows = (chunk: Buffer | string): boolean => {
            received += typeof chunk === "string" ? Buffer.byteLength(chunk) : chunk.length;
            return received > maxLength;
        };
        const overflowError = (): Error =>
            new Error(`Request body exceeds the max length of ${maxLength} bytes for content type ${this._contentType}`);

        if (isBuffered) {
            let overflowed: boolean = false;

            this._req.on("data", (chunk: any): void => {
                if (overflowed || this._isDisposed) return;
                if (overflows(chunk)) {
                    overflowed = true;
                    this._isReadEnd = true; // lets dispose() release the buffered data
                    return onReadEnd(overflowError());
                }
                this._parser.onRawData(chunk);
            });

            this._req.on("end", () => {
                this._isReadEnd = true;
                if (overflowed) return;
                return onReadEnd();
            });

            return;
        }

        const match: RegExpExecArray | null = RE_BOUNDARY.exec(
            this._contentType
        );

        if (!match) {
            return process.nextTick(() => {
                onReadEnd(new Error(
                    `Invalid or incomplete Content-Type header: ${this._contentType}`
                ));
            });
        }

        this._multipartParser = new Dicer({
            boundary: match[1] || match[2]
        });

        this._parser.limits = {
            maxFileSize: this._maxFileSize > 0 ? this._maxFileSize : this._maxUploadSize,
            // Text fields are held in memory, like buffered bodies.
            maxFieldSize: this._maxBuffLength
        };

        this._partListener = this.onPart(onReadEnd);

        this._multipartParser.on(
            "part", this._partListener
        );

        this._multipartParser.on("finish", (): void => {
            this._isReadEnd = true;
            return this.tryFinish(onReadEnd);
        });

        this._multipartParser.on(
            "error", this.finalEvent("error", onReadEnd)
        );

        // A client that disconnects mid-upload never ends the request, so Dicer never
        // finishes and parseAsync would wait forever. `complete` is false only when the
        // body was cut off; a normal close after the whole body is ignored.
        const req = this._req;
        const onClose = this.finalEvent("close", onReadEnd);
        req.once("close", (): void => {
            if (req.complete || this._isDisposed) return;
            onClose();
        });

        // Stop feeding the multipart parser (and so the temp files) once the body is over the limit.
        const onData = (chunk: Buffer | string): void => {
            if (this._isDisposed) {
                req.removeListener("data", onData);
                return;
            }
            if (!overflows(chunk)) return;
            req.removeListener("data", onData);
            if (this._multipartParser) {
                req.unpipe(this._multipartParser);
            }
            this._isReadEnd = true;
            this._part.length = 0;
            onReadEnd(overflowError());
        };
        req.on("data", onData);

        req.pipe(this._multipartParser);
    }

    /**
     * Releases the parser, its data parser, the multipart stream and request references. Safe to call more
     * than once.
     */
    public dispose(): void {

        if (this._isDisposed)
            return;

        this._isDisposed = true;

        if (this._isReadEnd) {
            this._parser.dispose();
            this._parser = null;
        }

        if (this._multipartParser) {
            this._req.unpipe(this._multipartParser);
            destroy(this._multipartParser);
            this._multipartParser = null;
        }

        this._req = null;
        this._part = null;
        this._contentType = null;
        this._contentLength = null;
    }
}

BodyParser.prototype.parse = deprecate(BodyParser.prototype.parse, '`BodyParser.parse` is depreciated, please use `BodyParser.parseAsync` instead.', '4.1.2');

/**
 * Creates a body parser for the given request.
 *
 * @param req The incoming request to parse.
 * @param tempDir Optional directory for temporary uploaded files.
 * @returns A new body parser instance.
 */
export function getBodyParser(
    req: IRequest,
    tempDir?: string
): IBodyParser {
    return new BodyParser(req, tempDir);
}
// 3:20 PM 5/6/2020