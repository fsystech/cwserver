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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MultipartDataReader = void 0;
const _path = __importStar(require("node:path"));
const node_stream_1 = require("node:stream");
const node_events_1 = require("node:events");
const destroy_1 = __importDefault(require("destroy"));
const fsCompat = __importStar(require("./fs-compat"));
const app_util_1 = require("./app-util");
const app_static_1 = require("./app-static");
const posted_file_info_1 = require("./posted-file-info");
class MultipartDataReader extends node_events_1.EventEmitter {
    /**
     * Whether the reader aborted early because of an error.
     *
     * @returns True if a forced exit occurred.
     */
    get forceExit() {
        return this._forceExit;
    }
    /**
     * Creates a multipart part reader in its initial state.
     */
    constructor() {
        super();
        this._ended = false;
        this._aborted = false;
        this._isDisposed = false;
        this._forceExit = false;
    }
    /**
     * Destroys the temporary file write stream if it is still open.
     */
    destroy() {
        if (this._writeStream && !this._writeStream.destroyed) {
            (0, destroy_1.default)(this._writeStream);
        }
    }
    /**
     * Marks a forced exit and emits an 'end' event with an error built from the reason.
     *
     * @param reason Message of the error to emit.
     */
    exit(reason) {
        this._forceExit = true;
        this.end(new Error(reason));
    }
    /**
     * Emits 'end' once; later calls are ignored.
     *
     * @param err Optional error the part ended with.
     */
    end(err) {
        if (this._ended)
            return;
        this._ended = true;
        this.emit("end", err || undefined);
    }
    /**
     * Stops an unfinished part because another part of the request failed: a file stops being written,
     * a field is not emitted, and the rest of the part is drained. Ends without an error of its own.
     * Does nothing once the part has ended.
     */
    abort() {
        if (this._ended || this._aborted)
            return;
        this._aborted = true;
        if (this._limiter && !this._limiter.destroyed) {
            this._limiter.destroy(new AbortError());
        }
    }
    /**
     * Default hook deciding whether to skip an uploaded file; it never skips. DataParser may replace it.
     *
     * @param fileInfo Information about the file being uploaded.
     * @returns False, meaning the file is kept.
     */
    skipFile(fileInfo) {
        return false;
    }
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
    read(stream, tempDir, limits = {}) {
        const maxFileSize = _limit(limits.maxFileSize);
        const maxFieldSize = _limit(limits.maxFieldSize);
        let fieldName = "", fileName = "", disposition = "", contentType = "", isFile = false;
        let partError;
        // Dicer emits 'error' on a part when the body ends before the part does (a truncated
        // upload) or its header is bad. With no listener Node throws it as an uncaught exception
        // and the process exits. Dicer also emits the error on the parser, so BodyParser still
        // rejects; here it only has to be caught.
        stream.on("error", (err) => {
            partError = err;
        });
        stream.once("header", (header) => {
            for (const [key, value] of Object.entries(header)) {
                if (!app_util_1.Util.isArrayLike(value))
                    continue;
                const part = value[0];
                if (!part)
                    continue;
                if (key === "content-disposition") {
                    if (part.indexOf("filename") > -1) {
                        fileName = _extractBetween(part, "filename=\"", "\"").trim();
                        if (fileName.length === 0) {
                            return this.exit(`Unable to extract filename form given header: ${part}`);
                        }
                        fieldName = _extractBetween(part, "name=\"", ";");
                        isFile = true;
                        disposition = part;
                        continue;
                    }
                    fieldName = _extractBetween(part, "name=\"", "\"");
                    continue;
                }
                if (key === "content-type") {
                    contentType = part.trim();
                }
            }
            if (!fieldName) {
                stream.resume();
                return this.exit("Multipart field name missing in content-disposition.");
            }
            if (!isFile) {
                const body = new app_static_1.BufferArray();
                let size = 0, tooLarge = false;
                stream.on("data", (chunk) => {
                    if (tooLarge || this._aborted)
                        return; // keep draining, store nothing
                    size += typeof chunk === "string" ? Buffer.byteLength(chunk) : chunk.length;
                    if (size > maxFieldSize) {
                        tooLarge = true;
                        body.dispose();
                        return this.exit(`Multipart field "${fieldName}" exceeds the max field size of ${maxFieldSize} bytes.`);
                    }
                    body.push(chunk);
                }).on("end", () => {
                    if (tooLarge)
                        return;
                    if (this._aborted) {
                        body.dispose();
                        return this.end();
                    }
                    this.emit("field", fieldName, body.data.toString());
                    body.dispose();
                    this.end(partError);
                });
                return;
            }
            if (contentType.length > 0) {
                const fileInfo = new posted_file_info_1.PostedFileInfo(disposition, fieldName.replace(/"/gi, ""), fileName.replace(/"/gi, ""), contentType.replace(/"/gi, ""), _path.resolve(`${tempDir}/${app_util_1.Util.UUID()}.temp`));
                if (this._aborted || this.skipFile(fileInfo)) {
                    stream.resume();
                    this.end();
                    return;
                }
                const tempFile = fileInfo.getTempPath();
                if (tempFile) {
                    // The part is piped (not pipeline'd) into the limiter so that a size error never
                    // destroys the part stream: Dicer waits for every part to end, and a destroyed
                    // part would stall the whole request. On error the part is unpiped and drained.
                    const limiter = _sizeLimiter(maxFileSize, fileInfo.getFileName());
                    this._limiter = limiter;
                    this._writeStream = (0, node_stream_1.pipeline)(limiter, fsCompat.createWriteStream(tempFile, { flags: 'a' }), (err) => {
                        this.destroy();
                        if (err) {
                            stream.unpipe(limiter);
                            if (err instanceof FileSizeError) {
                                this._forceExit = true;
                            }
                            stream.resume();
                        }
                        this.end(err instanceof AbortError ? undefined : err);
                    });
                    stream.once("error", (err) => {
                        limiter.destroy(err);
                    });
                    stream.pipe(limiter);
                    this.emit("file", fileInfo);
                }
            }
            else {
                return this.exit("Content type not found in requested file....");
            }
        });
    }
    /**
     * Removes all listeners, destroys the write stream and clears state. Safe to call more than once.
     */
    dispose() {
        if (this._isDisposed)
            return;
        this._isDisposed = true;
        this.removeAllListeners();
        this.destroy();
        this._writeStream = null;
        this._limiter = undefined;
        this._forceExit = null;
    }
}
exports.MultipartDataReader = MultipartDataReader;
/** Raised when an uploaded file goes over the max file size. */
class FileSizeError extends Error {
}
/** Used to stop a file whose request already failed on another part. */
class AbortError extends Error {
}
/**
 * Turns an optional limit into a number of bytes; missing, non-finite or non-positive means no limit.
 *
 * @param value The configured limit.
 * @returns The limit, or Infinity for none.
 */
function _limit(value) {
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : Infinity;
}
/**
 * Creates a pass-through stream that fails with a FileSizeError once more than `max` bytes went through.
 *
 * @param max Largest allowed number of bytes.
 * @param fileName Name of the file, for the error message.
 * @returns The limiting transform stream.
 */
function _sizeLimiter(max, fileName) {
    let size = 0;
    return new node_stream_1.Transform({
        transform(chunk, _encoding, callback) {
            size += chunk.length;
            if (size > max) {
                return callback(new FileSizeError(`Uploaded file "${fileName}" exceeds the max file size of ${max} bytes.`));
            }
            callback(null, chunk);
        }
    });
}
/**
 * Returns the text between the first occurrence of one separator and the next occurrence of another.
 *
 * @param data Text to search.
 * @param separator1 Separator marking the start.
 * @param separator2 Separator marking the end.
 * @returns The text between the separators, or an empty string if either is not found.
 */
function _extractBetween(data, separator1, separator2) {
    let result = "";
    let start = 0;
    let limit = 0;
    start = data.indexOf(separator1);
    if (start >= 0) {
        start += separator1.length;
        limit = data.indexOf(separator2, start);
        if (limit > -1)
            result = data.substring(start, limit);
    }
    return result;
}
//# sourceMappingURL=multipart-data-reader.js.map