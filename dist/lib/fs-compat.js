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
exports.createWriteStream = createWriteStream;
// 5:17 PM 6/15/2020
// by rajib chy
const node_sea_1 = require("node:sea");
const _fs = __importStar(require("node:fs"));
const _isSEA = (0, node_sea_1.isSea)();
/**
 * Filesystem overrides for Node.js SEA compatibility.
 *
 * Intentionally omits `writev` to disable vectored writes
 * and bypass native `writev` runtime failures.
 */
const _writeStreamOptions = _isSEA ? {
    fs: {
        open: _fs.open,
        write: _fs.write,
        close: _fs.close
    }
} : {};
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
function createWriteStream(path, options) {
    if (!_isSEA)
        return _fs.createWriteStream(path, options);
    return _fs.createWriteStream(path, {
        ..._writeStreamOptions,
        ...(typeof options === "string"
            ? { encoding: options }
            : options)
    });
}
//# sourceMappingURL=fs-compat.js.map