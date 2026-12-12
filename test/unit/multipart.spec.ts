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

// Multipart building blocks, driven by fake part streams instead of real HTTP requests.
import 'mocha';
import expect from 'expect';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PassThrough } from 'stream';
import { PostedFileInfo } from '../../lib/posted-file-info';
import { MultipartDataReader, type MultipartLimits } from '../../lib/multipart-data-reader';
import { DataParser } from '../../lib/data-parser';
import { expectThrow, expectReject } from '../support/assert';

/** A fake Dicer part: a readable stream that emits `header` first. */
function part(header: Record<string, any>, body?: string): any {
    const stream = new PassThrough();
    setImmediate(() => {
        stream.emit("header", header);
        if (body !== undefined) stream.end(body);
    });
    return stream;
}

const fileHeader = (name: string, fileName: string, type?: string) => ({
    "content-disposition": [`form-data; name="${name}"; filename="${fileName}"`],
    ...(type ? { "content-type": [type] } : {})
});

describe("multipart", () => {
    let tmp: string;

    beforeEach(() => {
        tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cwserver-mp-"));
    });

    afterEach(() => {
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    describe("PostedFileInfo", () => {
        const make = (content: string = "data") => {
            const temp = path.join(tmp, `${Math.random()}.temp`);
            fs.writeFileSync(temp, content);
            return new PostedFileInfo("form-data", "field", "a.txt", "text/plain", temp);
        };

        it("exposes the part metadata", () => {
            const pf = make();
            expect(pf.getContentDisposition()).toBe("form-data");
            expect(pf.getName()).toBe("field");
            expect(pf.getFileName()).toBe("a.txt");
            expect(pf.getContentType()).toBe("text/plain");
            expect(pf.getTempPath()).toContain(".temp");
            pf.dispose();
            pf.dispose();
        });

        it("reads the temp file in every flavour", async () => {
            const pf = make("hello");
            expect(pf.readSync().toString()).toBe("hello");
            expect((await pf.readAsync()).toString()).toBe("hello");
            const viaCb = await new Promise<Buffer>((resolve) => pf.read((_e, d) => resolve(d)));
            expect(viaCb.toString()).toBe("hello");
            pf.dispose();
        });

        it("reports read errors to the callback", async () => {
            const pf = make();
            fs.unlinkSync(pf.getTempPath());
            const err = await new Promise<any>((resolve) => pf.read((e) => resolve(e)));
            expect(err).toBeInstanceOf(Error);
            pf.dispose(); // temp file is already gone
        });

        it("moves the file and refuses to touch it afterwards", async () => {
            const a = make();
            a.saveAsSync(path.join(tmp, "a.out"));
            expectThrow(() => a.readSync());
            await expectReject(() => a.readAsync());
            await expectReject(() => a.saveAsAsync(path.join(tmp, "x")));
            expectThrow(() => a.saveAs(path.join(tmp, "x"), () => void 0));
            expectThrow(() => a.read(() => void 0));

            const b = make();
            await b.saveAsAsync(path.join(tmp, "b.out"));
            expect(fs.existsSync(path.join(tmp, "b.out"))).toBe(true);

            const c = make();
            // a failing move is swallowed by saveAsAsync
            await c.saveAsAsync(path.join(tmp, "no", "such", "dir", "c.out"));

            const d = make();
            const err = await new Promise<any>((resolve) => d.saveAs(path.join(tmp, "d.out"), resolve));
            expect(err).toBeNull();
            const e = make();
            const err2 = await new Promise<any>((resolve) => e.saveAs(path.join(tmp, "no", "such", "e.out"), resolve));
            expect(err2).toBeInstanceOf(Error);
        });

        it("keeps a file whose path was changed", () => {
            const pf = make();
            const kept = pf.getTempPath();
            pf.changePath(kept);
            pf.dispose();
            expect(fs.existsSync(kept)).toBe(true);
        });

        it("returns nothing when validation is bypassed", async () => {
            // validate() throws on failure; these guards only run if it is overridden.
            const pf: any = make();
            pf.validate = () => false;
            expect(pf.readSync()).toBeNull();
            expect(await pf.readAsync()).toBeNull();
            expect(pf.read((): void => void 0)).toBeUndefined();
            expect(pf.saveAsSync("x")).toBeUndefined();
            expect(await pf.saveAsAsync("x")).toBeUndefined();
            expect(pf.saveAs("x", (): void => void 0)).toBeUndefined();
            pf.dispose();
        });
    });

    describe("MultipartDataReader", () => {
        const read = (stream: any, setup?: (r: MultipartDataReader) => void, limits?: MultipartLimits) => new Promise<{
            err?: Error; fields: Record<string, string>; files: any[]; reader: MultipartDataReader
        }>((resolve) => {
            const reader = new MultipartDataReader();
            const fields: Record<string, string> = {};
            const files: any[] = [];
            if (setup) setup(reader);
            reader.on("field", (k, v) => { fields[k] = v; })
                .on("file", (f) => files.push(f))
                .on("end", (err) => resolve({ err, fields, files, reader }));
            reader.read(stream, tmp, limits);
        });

        it("reads a text field, ignoring odd header values", async () => {
            const r = await read(part({
                "content-disposition": ['form-data; name="title"'],
                "x-not-array": "ignored",
                "x-empty": [""]
            }, "Hello"));
            expect(r.err).toBeUndefined();
            expect(r.fields.title).toBe("Hello");
            expect(r.reader.forceExit).toBe(false);
            r.reader.dispose();
            r.reader.dispose();
        });

        it("writes a file part to the temp directory", async () => {
            const r = await read(part(fileHeader("doc", "a.txt", "text/plain"), "file body"));
            expect(r.err).toBeFalsy();
            expect(r.files.length).toBe(1);
            expect(fs.readFileSync(r.files[0].getTempPath(), "utf8")).toBe("file body");
            r.files[0].dispose();
        });

        it("skips a file chosen by skipFile()", async () => {
            const r = await read(part(fileHeader("doc", "skip.txt", "text/plain"), "x"), (reader) => {
                reader.skipFile = () => true;
            });
            expect(r.err).toBeUndefined();
            expect(r.files.length).toBe(0);
        });

        it("fails on a blank file name, a missing name and a missing content type", async () => {
            let r = await read(part(fileHeader("doc", " ", "text/plain"), "x"));
            expect(r.err).toBeInstanceOf(Error);
            expect(r.reader.forceExit).toBe(true);

            r = await read(part({ "content-disposition": ["form-data"] }, "x"));
            expect(r.err?.message).toContain("field name missing");

            r = await read(part(fileHeader("doc", "a.txt"), "x"));
            expect(r.err?.message).toContain("Content type not found");
        });

        it("reports a part stream error at the end of a field", async () => {
            const stream = new PassThrough();
            const done = read(stream);
            setImmediate(() => {
                stream.emit("header", { "content-disposition": ['form-data; name="f"'] });
                stream.emit("error", new Error("truncated"));
                stream.end("partial");
            });
            const r = await done;
            expect(r.err?.message).toBe("truncated");
        });

        it("stops writing a file over maxFileSize, but still drains the part", async () => {
            const stream = part(fileHeader("doc", "big.bin", "application/octet-stream"), "x".repeat(64));
            let drained = false;
            stream.on("end", () => { drained = true; });
            const r = await read(stream, undefined, { maxFileSize: 10 });
            expect(r.err?.message).toContain("exceeds the max file size of 10 bytes");
            expect(r.reader.forceExit).toBe(true);
            expect(fs.statSync(r.files[0].getTempPath()).size).toBeLessThanOrEqual(10);
            // Dicer waits for every part to end; a stalled part would hang the whole request.
            await new Promise(res => setImmediate(res));
            expect(drained).toBe(true);
            r.files[0].dispose();
        });

        it("accepts a file of exactly maxFileSize", async () => {
            const r = await read(part(fileHeader("doc", "ok.bin", "application/octet-stream"), "x".repeat(10)), undefined, { maxFileSize: 10 });
            expect(r.err).toBeFalsy();
            expect(r.reader.forceExit).toBe(false);
            expect(fs.readFileSync(r.files[0].getTempPath()).length).toBe(10);
            r.files[0].dispose();
        });

        it("refuses a text field over maxFieldSize without emitting it", async () => {
            const r = await read(part({ "content-disposition": ['form-data; name="note"'] }, "y".repeat(64)), undefined, { maxFieldSize: 8 });
            expect(r.err?.message).toContain('field "note" exceeds the max field size of 8 bytes');
            expect(r.reader.forceExit).toBe(true);
            expect(r.fields.note).toBeUndefined();
        });

        it("defaults to keeping every file", () => {
            expect(new MultipartDataReader().skipFile({} as any)).toBe(false);
        });
    });

    describe("DataParser", () => {

        it("collects raw data, fields, files and errors", async () => {
            const parser = new DataParser(tmp);
            parser.onRawData("a=1");
            parser.onRawData(Buffer.from("&b=2"));
            expect(parser.body.toString()).toBe("a=1&b=2");

            await new Promise<void>((resolve) => parser.onPart(part({ "content-disposition": ['form-data; name="c"'] }, "3 4"), () => resolve()));
            expect(parser.getMultipartBody()).toEqual({ c: "3%204" });
            expect(parser.getRawData()).toBe("a=1&b=2&c=3%204");

            await new Promise<void>((resolve) => parser.onPart(part(fileHeader("f", "x.txt", "text/plain"), "x"), () => resolve(), () => false));
            expect(parser.files.length).toBe(1);

            expect(parser.getError()).toBeUndefined();
            const forced = await new Promise<boolean>((resolve) => parser.onPart(part({ "content-disposition": ["form-data"] }, ""), resolve));
            expect(forced).toBe(true);
            expect(parser.getError()).toContain("field name missing");

            parser.dispose();
            parser.dispose();
        });

        it("ignores everything once disposed", async () => {
            const parser = new DataParser(tmp);
            parser.dispose();
            parser.onRawData("x");
            expect(parser.getRawData()).toBeNull();
            expect(parser.getMultipartBody()).toBeNull();
            expect(parser.getError()).toBeNull();
            let called = false;
            parser.onPart(part({}, ""), () => { called = true; });
            await new Promise(r => setImmediate(r));
            expect(called).toBe(false);
        });

        it("drops reader events that arrive after dispose", async () => {
            const parser: any = new DataParser(tmp);
            let ended = false;
            parser.onPart(new PassThrough(), () => { ended = true; });
            const reader = parser._readers[0];
            // Simulate the race: the parser is disposed while its reader is still emitting.
            parser._isDisposed = true;
            reader.emit("file", {});
            reader.emit("field", "late", "value");
            reader.emit("end");
            expect(ended).toBe(false);
            parser._isDisposed = false;
            parser.dispose();
        });
    });
});
