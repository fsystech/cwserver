import type { IRequest } from './request';
import { type IDispose, type ErrorHandler } from './app-static';
import { type IPostedFileInfo } from './posted-file-info';
export type UploadFileInfo = {
    contentType: string;
    name: string;
    fileName: string;
    contentDisposition: string;
    tempPath: string | undefined;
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
    saveAs(outdir: string, next: (err: Error | NodeJS.ErrnoException | null) => void, errorHandler: ErrorHandler): void;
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
    getFilesAsync(next: (file: IPostedFileInfo) => Promise<void>): Promise<void>;
}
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
export declare function decodeBodyBuffer(buff: Buffer): Record<string, string>;
/**
 * Creates a body parser for the given request.
 *
 * @param req The incoming request to parse.
 * @param tempDir Optional directory for temporary uploaded files.
 * @returns A new body parser instance.
 */
export declare function getBodyParser(req: IRequest, tempDir?: string): IBodyParser;
