import { EventEmitter } from 'node:events';
import { PartStream } from "./dicer";
import { type IDispose } from "./app-static";
import { type IPostedFileInfo } from "./posted-file-info";
/** Size limits applied to one multipart part. A missing or non-positive value means no limit. */
export type MultipartLimits = {
    /** Largest number of bytes one uploaded file may have. */
    maxFileSize?: number;
    /** Largest number of bytes one text field may have (fields are held in memory). */
    maxFieldSize?: number;
};
export interface IMultipartDataReader extends IDispose {
    readonly forceExit: boolean;
    skipFile(fileInfo: IPostedFileInfo): boolean;
    read(stream: PartStream, tempDir: string, limits?: MultipartLimits): void;
    abort(): void;
    on(ev: "field", handler: (key: string, buff: string) => void): IMultipartDataReader;
    on(ev: "file", handler: (file: IPostedFileInfo) => void): IMultipartDataReader;
    on(ev: "end", handler: (err?: Error) => void): IMultipartDataReader;
}
export declare class MultipartDataReader extends EventEmitter implements IMultipartDataReader {
    private _forceExit;
    private _writeStream?;
    private _ended;
    private _aborted;
    private _limiter?;
    private _isDisposed;
    /**
     * Whether the reader aborted early because of an error.
     *
     * @returns True if a forced exit occurred.
     */
    get forceExit(): boolean;
    /**
     * Creates a multipart part reader in its initial state.
     */
    constructor();
    /**
     * Destroys the temporary file write stream if it is still open.
     */
    private destroy;
    /**
     * Marks a forced exit and emits an 'end' event with an error built from the reason.
     *
     * @param reason Message of the error to emit.
     */
    private exit;
    /**
     * Emits 'end' once; later calls are ignored.
     *
     * @param err Optional error the part ended with.
     */
    private end;
    /**
     * Stops an unfinished part because another part of the request failed: a file stops being written,
     * a field is not emitted, and the rest of the part is drained. Ends without an error of its own.
     * Does nothing once the part has ended.
     */
    abort(): void;
    /**
     * Default hook deciding whether to skip an uploaded file; it never skips. DataParser may replace it.
     *
     * @param fileInfo Information about the file being uploaded.
     * @returns False, meaning the file is kept.
     */
    skipFile(fileInfo: IPostedFileInfo): boolean;
    /**
     * Reads one multipart part. After the header arrives it determines field or file; fields are buffered
     * and emitted as 'field', files are streamed to a temp file and emitted as 'file'. Emits 'end' when
     * done or with an error for missing name, filename or content type.
     *
     * @param stream The multipart part stream to read.
     * @param tempDir Directory where uploaded file contents are written temporarily.
     * @param limits Optional size limits. A file or field over its limit ends the part with an error and a
     *   forced exit; the rest of the part is drained, not stored.
     */
    read(stream: PartStream, tempDir: string, limits?: MultipartLimits): void;
    /**
     * Removes all listeners, destroys the write stream and clears state. Safe to call more than once.
     */
    dispose(): void;
}
