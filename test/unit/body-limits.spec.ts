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

// Upload size limits, URL-encoded decoding and the socket.io connection gate.
import 'mocha';
import expect from 'expect';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PassThrough } from 'stream';
import { getBodyParser, decodeBodyBuffer, type IBodyParser } from '../../lib/body-parser';
import { wsClient, socketInitilizer } from '../../lib/ws';
import { expectThrow } from '../support/assert';

const BOUNDARY = "----cwserver-limits";

type FilePart = { name: string; fileName?: string; body: string };

/** Builds a multipart/form-data body; parts with a fileName are files. */
function multipart(parts: FilePart[]): string {
    return parts.map(p => {
        const disposition = p.fileName
            ? `Content-Disposition: form-data; name="${p.name}"; filename="${p.fileName}"\r\nContent-Type: application/octet-stream`
            : `Content-Disposition: form-data; name="${p.name}"`;
        return `--${BOUNDARY}\r\n${disposition}\r\n\r\n${p.body}\r\n`;
    }).join("") + `--${BOUNDARY}--\r\n`;
}

/** A stand-in for IRequest: a stream with headers, which delivers `body` on the next tick. */
function fakeRequest(body: string, contentType: string, contentLength: number = Buffer.byteLength(body)): any {
    const req: any = new PassThrough();
    const headers: Record<string, string> = {
        "content-type": contentType, "content-length": String(contentLength)
    };
    req.get = (name: string) => headers[name.toLowerCase()];
    req.complete = false;
    setImmediate(() => {
        req.complete = true;
        req.end(body);
    });
    return req;
}

/** Like fakeRequest, but delivers each chunk on its own, 30 ms apart. */
function chunkedRequest(chunks: string[], contentType: string): any {
    const req: any = new PassThrough();
    const headers: Record<string, string> = {
        "content-type": contentType,
        "content-length": String(chunks.reduce((n, c) => n + Buffer.byteLength(c), 0))
    };
    req.get = (name: string) => headers[name.toLowerCase()];
    req.complete = false;
    const write = (i: number): void => {
        if (i === chunks.length) {
            req.complete = true;
            return void req.end();
        }
        req.write(chunks[i]);
        setTimeout(() => write(i + 1), 30);
    };
    setImmediate(() => write(0));
    return req;
}

const multipartType = `multipart/form-data; boundary=${BOUNDARY}`;

describe("body limits", () => {
    let tmp: string;
    let parser: IBodyParser | undefined;

    beforeEach(() => {
        tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cwserver-limit-"));
    });

    afterEach(() => {
        parser?.dispose();
        parser = undefined;
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    describe("decodeBodyBuffer", () => {
        const decode = (body: string) => decodeBodyBuffer(Buffer.from(body));

        it("decodes each value exactly once", () => {
            expect(decode("a=%2541").a).toBe("%41");      // not "A"
            expect(decode("a=1%2B1").a).toBe("1+1");      // not "1 1"
            expect(decode("a=b+c&k%20y=v").a).toBe("b c");
            expect(decode("k%20y=v")["k y"]).toBe("v");
        });

        it("does not throw on values that decode to a lone percent sign", () => {
            expect(decode("a=100%25").a).toBe("100%");
            expect(decode("a=%E0%A4%A").a).toBeDefined();
        });

        it("still skips empty values", () => {
            expect(decode("p=10&a")).toEqual({ p: "10" });
        });
    });

    describe("multipart", () => {

        it("returns text fields decoded from getJson()", async () => {
            const body = multipart([{ name: "c", body: "3 4" }, { name: "pct", body: "100%" }]);
            parser = getBodyParser(fakeRequest(body, multipartType), tmp);
            await parser.parseAsync();
            expect(parser.getJson()).toEqual({ c: "3 4", pct: "100%" });
        });

        it("refuses a multipart body whose content-length is over the upload limit", async () => {
            const body = multipart([{ name: "f", fileName: "a.bin", body: "x".repeat(200) }]);
            parser = getBodyParser(fakeRequest(body, multipartType), tmp).setMaxUploadSize(100);
            await expect(parser.parseAsync()).rejects.toThrow("Max upload size max:100");
            expect(fs.readdirSync(tmp)).toEqual([]);
        });

        it("refuses a multipart body that sends more than its content-length", async () => {
            const body = multipart([{ name: "f", fileName: "a.bin", body: "x".repeat(500) }]);
            parser = getBodyParser(fakeRequest(body, multipartType, 50), tmp).setMaxUploadSize(100);
            await expect(parser.parseAsync()).rejects.toThrow("exceeds the max length of 100 bytes");
        });

        it("applies the 100 MB default upload limit", async () => {
            parser = getBodyParser(fakeRequest("", multipartType, 1024 * 1024 * 100 + 1), tmp);
            await expect(parser.parseAsync()).rejects.toThrow("Max upload size");
        });

        it("refuses a file over the file limit and does not write the parts after it", async () => {
            const body = multipart([
                { name: "big", fileName: "big.bin", body: "x".repeat(300) },
                { name: "next", fileName: "next.bin", body: "next file" },
                { name: "field", body: "later field" }
            ]);
            parser = getBodyParser(fakeRequest(body, multipartType), tmp).setMaxFileSize(100);
            await expect(parser.parseAsync()).rejects.toThrow('Uploaded file "big.bin" exceeds the max file size of 100 bytes');
            const data: any = (parser as any)._parser;
            // The over-limit file stopped at the limit, and a part that was already in flight in the
            // same chunk was aborted, so the disk holds at most the limit plus that part's start.
            const big = data.files.find((f: any) => f.getFileName() === "big.bin");
            expect(fs.statSync(big.getTempPath()).size).toBeLessThanOrEqual(100);
            const written = fs.readdirSync(tmp).reduce((n, f) => n + fs.statSync(path.join(tmp, f)).size, 0);
            expect(written).toBeLessThanOrEqual(100 + "next file".length);
        });

        it("skips the parts that arrive after a file went over the limit", async () => {
            const body = multipart([
                { name: "big", fileName: "big.bin", body: "x".repeat(300) },
                { name: "next", fileName: "next.bin", body: "next file" },
                { name: "field", body: "later field" }
            ]);
            const cut = body.indexOf(`--${BOUNDARY}`, 10);
            parser = getBodyParser(chunkedRequest([body.slice(0, cut), body.slice(cut)], multipartType), tmp).setMaxFileSize(100);
            await expect(parser.parseAsync()).rejects.toThrow("exceeds the max file size");
            const data: any = (parser as any)._parser;
            expect(data.files.map((f: any) => f.getFileName())).toEqual(["big.bin"]);
            expect(data.getMultipartBody()).toEqual({});
        });

        it("refuses a text field over the in-memory buffer limit", async () => {
            const body = multipart([{ name: "note", body: "y".repeat(2048) }]);
            parser = getBodyParser(fakeRequest(body, multipartType), tmp).setMaxBuffLength(1024);
            await expect(parser.parseAsync()).rejects.toThrow('field "note" exceeds the max field size of 1024 bytes');
        });

        it("accepts files within the limits", async () => {
            const body = multipart([
                { name: "a", fileName: "a.bin", body: "x".repeat(100) },
                { name: "b", fileName: "b.bin", body: "y".repeat(100) }
            ]);
            parser = getBodyParser(fakeRequest(body, multipartType), tmp).setMaxFileSize(100).setMaxUploadSize(1024);
            await parser.parseAsync();
            expect(parser.getUploadFileInfo().length).toBe(2);
        });

        it("rejects invalid limit values", () => {
            parser = getBodyParser(fakeRequest("", multipartType), tmp);
            for (const bad of [0, -1, NaN, Infinity]) {
                expectThrow(() => parser!.setMaxUploadSize(bad));
                expectThrow(() => parser!.setMaxFileSize(bad));
            }
        });
    });

    describe("buffered bodies", () => {

        it("refuses a body that sends more than its content-length", async () => {
            parser = getBodyParser(fakeRequest("a=" + "x".repeat(500), "application/x-www-form-urlencoded", 10), tmp)
                .setMaxBuffLength(100);
            await expect(parser.parseAsync()).rejects.toThrow("exceeds the max length of 100 bytes");
        });
    });

    describe("socket.io connection gate", () => {

        /** Wires a socket server to a fake socket.io and returns its connection middleware. */
        function middleware(gate: () => boolean | void, parseSession: () => any = () => ({ isAuthenticated: false })) {
            let use: ((socket: any, next: (err?: any) => void) => void) | undefined;
            const io: any = {
                _path: "/socket.io",
                close() { /* nothing */ },
                use(fn: any) { use = fn; return io; },
                on() { return io; }
            };
            const server: any = { config: { socketPath: "/ws" }, on() { /* nothing */ }, parseSession };
            const info = wsClient();
            info.on("getClient", () => ({}));
            info.on("beforeInitiateConnection", gate);
            socketInitilizer(server, info).create(() => io, {} as any);
            return () => new Promise<any>((resolve) => use!({ request: { headers: {} } }, resolve));
        }

        it("lets the connection through when the hook returns true", async () => {
            expect(await middleware(() => true)()).toBeUndefined();
        });

        it("refuses, instead of leaving the handshake open, when the hook returns false or nothing", async () => {
            expect(await middleware(() => false)()).toBeInstanceOf(Error);
            expect(await middleware(() => void 0)()).toBeInstanceOf(Error);
        });

        it("refuses when the hook or the session parser throws", async () => {
            expect(await middleware(() => { throw new Error("boom"); })()).toBeInstanceOf(Error);
            const err = await middleware(() => true, () => { throw new Error("bad cookie"); })();
            expect(err).toBeInstanceOf(Error);
            expect(err.message).toBe("Connection refused");
        });
    });
});
