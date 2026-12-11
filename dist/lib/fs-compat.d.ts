import * as _fs from "node:fs";
import type { PathLike, WriteStream } from "node:fs";
/**
 * Writable stream options inferred from the native filesystem API
 * to maintain compatibility across different @types/node versions.
 */
type WriteStreamOptions = Exclude<Parameters<typeof _fs.createWriteStream>[1], string | undefined>;
/**
 * Creates a writable file stream with Node.js SEA compatibility.
 *
 * When running inside a Single Executable Application (SEA),
 * native vectored writes (`writev`) are disabled to work around
 * filesystem binding compatibility issues.
 *
 * Outside SEA, delegates directly to the native `fs.createWriteStream()`
 * implementation without modifying the supplied options.
 *
 * Preserves asynchronous file operations, stream buffering,
 * backpressure, and automatic file descriptor management.
 *
 * @param path - The destination file path.
 * @param options - The stream encoding or writable stream configuration.
 * @returns The initialized writable file stream.
 *
 * @remarks
 * Disabling vectored writes may reduce performance when writing
 * multiple buffered chunks. Caller-provided filesystem overrides
 * take precedence over the default SEA compatibility options.
 *
 * @see {@link _fs.createWriteStream}
 */
export declare function createWriteStream(path: PathLike, options?: BufferEncoding | WriteStreamOptions): WriteStream;
export {};
