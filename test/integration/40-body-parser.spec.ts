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

// POST bodies: JSON, URL-encoded, raw text and multipart uploads.
import 'mocha';
import expect from 'expect';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as fsCompat from "../../lib/fs-compat";
import { Util } from '../../lib/app-util';
import { http, server, url, repoRoot } from '../support/server';
import { expectType } from '../support/assert';

const MOBILE_UA = "Mozilla/5.0 (Linux; Android 5.0; SM-G900P Build/LRX21T) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/84.0.4147.68 Mobile Safari/537.36";
const IPAD_UA = "Mozilla/5.0 (iPad; CPU OS 11_0 like Mac OS X) AppleWebKit/604.1.34 (KHTML, like Gecko) Version/11.0 Mobile/15A5341f Safari/604.1";
const person = { name: 'rajibs', occupation: 'kutukutu' };

/** Writes `size` bytes of `chunk` (repeated) to `file`. */
async function writeFile(file: string, size: number, chunk: () => Buffer): Promise<void> {
    const writer = fsCompat.createWriteStream(file);
    let written = 0;
    while (written < size) {
        const buff = chunk();
        written += buff.byteLength;
        if (!writer.write(buff)) await new Promise(r => writer.once("drain", r));
    }
    await new Promise<void>(r => writer.end(r));
}

describe("body parser", () => {

    describe("simple bodies", () => {

        it("parses application/json", async () => {
            const res = await http.post("/post")
                .set("Content-Type", "application/json").set("User-Agent", MOBILE_UA)
                .send(JSON.stringify(person));
            expect(res.status).toBe(200);
            expectType(res.header["content-type"], "application/json");
            expect(res.body.name).toBe("rajibs");
            expect(res.body.isJson).toBe(true);
        });

        it("reports an unknown content type", async () => {
            const res = await http.post("/post?task=ERROR")
                .set("Content-Type", "app/body").set("User-Agent", IPAD_UA)
                .send(JSON.stringify(person));
            expect(res.status).toBe(200);
            expect(res.body.error).toBe(true);
        });

        it("rejects a body larger than the limit", async function () {
            this.timeout(5000);
            const res = await http.post("/post-data").type("form").send({
                ...person, uuid: Util.UUID(), large: crypto.randomBytes(1024 * 5).toString("hex")
            });
            expect(res.status).toBe(500);
        });

        it("parses text/plain", async function () {
            this.timeout(10000);
            const res = await http.post("/post-text-data").type("text")
                .send(JSON.stringify({ ...person, data: "Hello world Not Working".repeat(10) }));
            expect(res.status).toBe(200);
            expect(res.body.length).toBeGreaterThan(0);
        });

        it("parses application/x-www-form-urlencoded", async function () {
            this.timeout(10000);
            const res = await http.post("/post-test-data").type("form")
                .send({ ...person, data: "Hello world Not Working".repeat(10) });
            expect(res.status).toBe(200);
            expect(res.body.name).toBe("rajibs");
        });

        it("parses a body in an async handler", async () => {
            const res = await http.post("/post-async/10").type("form").send({ ...person, kv: "" });
            expect(res.status).toBe(200);
            expectType(res.header["content-type"], "text/html");
        });

        it("answers 404 for an unknown POST route", async () => {
            const res = await http.post("/post/invalid-route")
                .set("Content-Type", "application/json").send(JSON.stringify(person));
            expect(res.status).toBe(404);
        });

        it("normalizes JSON and form payloads on request", async () => {
            const json = await http.post("/body-normalize")
                .set("Content-Type", "application/json")
                .send('{"name":"a\\u0001b","nested":{"x":1},"__proto__":{"polluted":true}}');
            expect(json.status).toBe(200);
            expect(json.body.polluted).toBeUndefined();
            expect(json.body.nested).toEqual({ x: 1 });

            const form = await http.post("/body-normalize").type("form").send({ a: "1" });
            expect(form.status).toBe(200);
            expect(form.body.a).toBe("1");
        });

        it("refuses getJson() on a raw text body", async () => {
            const res = await http.post("/body-normalize").type("text").send("plain text");
            expect(res.status).toBe(500);
        });

        it("answers 500 for an empty body", async () => {
            const res = await http.post("/body-normalize").set("Content-Type", "application/json");
            expect(res.status).toBe(500);
        });
    });

    describe("multipart", () => {
        const schemaFile = path.join(repoRoot, "schema.json");

        it("parses a multipart field sent by superagent", async () => {
            const res = await http.post("/form-data").field("token", "9256");
            expect(res.status).toBe(200);
            expectType(res.header["content-type"], "application/json");
        });

        it("rejects multipart without a boundary", async () => {
            const form = new FormData();
            form.append("username", "fsys");
            const res = await fetch(url("/form-data"), {
                method: "POST", body: form, headers: { "content-type": "multipart/form-data" }
            });
            expect(res.ok).toBe(false);
            await res.text();
        });

        it("parses multipart fields sent by fetch", async () => {
            const form = new FormData();
            form.append("username", "fsys");
            form.append("age", "41");
            const res = await fetch(url("/form-data"), { method: "POST", body: form });
            expect(res.ok).toBe(true);
            expect(await res.json()).toBeInstanceOf(Object);
        });

        it("skips files chosen by skipFile()", async function () {
            this.timeout(5000);
            const res = await http.post("/upload-skip")
                .attach("post-file", schemaFile)
                .attach("post-file_2", path.join(repoRoot, "index.ts"));
            expect(res.status).toBe(200);
            expect(res.body).toBeInstanceOf(Array);
        });

        const upload = async (saveto?: string, reqPath: string = "/upload") => {
            const req = http.post(reqPath)
                .field("name", "application/json")
                .field("cname", "application/json")
                .query({ saveto });
            if (reqPath === "/upload") {
                req.attach("post-file", schemaFile).attach("post-file_2", schemaFile).attach("post-file_3", schemaFile);
            } else {
                req.attach("post-file", schemaFile);
            }
            const res = await req;
            expect(res.status).toBe(200);
            expect(res.body.contentType).toBe("application/json");
            expect(res.body.fileName).toBe("schema.json");
            expect(String(res.body.name)).toContain("post-file");
        };

        it("uploads files and saves each one", () => upload());
        it("uploads files and saves them in bulk", () => upload("true"));
        it("uploads files and disposes them", () => upload("C"));
        it("uploads with the callback (non-blocking) API", () => upload(undefined, "/upload-non-bolock"));

        it("uploads files with the async API", async () => {
            const res = await http.post("/upload-async")
                .attach("post-file", schemaFile)
                .attach("post-file_2", schemaFile);
            expect(res.status).toBe(200);
            expect(res.body.count).toBe(2);
            expect(res.body.sizes.every((n: number) => n > 0)).toBe(true);
        });

        it("uploads files with the async API and no files", async () => {
            const res = await http.post("/upload-async").field("only", "field");
            expect(res.status).toBe(200);
            expect(res.body.count).toBe(0);
        });

        it("rejects a file part without a content type", async () => {
            const tempz = server().mapPath(`/web/${Util.UUID()}.tempz`);
            fs.writeFileSync(tempz, "This is normal line\n".repeat(5));
            const res = await http.post("/upload-invalid-file")
                .attach("post-file", fs.createReadStream(tempz), { contentType: " ", filename: "temp" });
            expect(res.status).toBe(500);
        });

        it("rejects a file part with a blank file name", async () => {
            const tempz = server().mapPath(`/web/${Util.UUID()}.tempz`);
            fs.writeFileSync(tempz, "This is normal line\n".repeat(5));
            const res = await http.post("/upload-invalid-file")
                .attach("post-file", fs.createReadStream(tempz), { filename: " " });
            expect(res.status).toBe(500);
        });

        it("rejects a part without a field name", async () => {
            const boundary = "----cwserver-test";
            const body = `--${boundary}\r\nContent-Disposition: form-data\r\n\r\nvalue\r\n--${boundary}--\r\n`;
            const res = await http.post("/upload-invalid-file")
                .set("Content-Type", `multipart/form-data; boundary=${boundary}`).send(body);
            expect(res.status).toBe(500);
        });

        it("uploads a file larger than one buffer", async function () {
            this.timeout(50000);
            const largeFile = server().mapPath("/web/learge.txt");
            await writeFile(largeFile, 16600, () => Buffer.from("This is normal line\n".repeat(5)));
            const res = await http.post("/upload-test").attach("post-file", largeFile);
            expect(res.status).toBe(200);
            expect(res.body.name).toBe("post-file");
        });

        it("survives a client that aborts mid-upload", function (done) {
            this.timeout(50000);
            const largeFile = server().mapPath("/web/large.bin");
            writeFile(largeFile, 5 * 1024 * 1024, () => crypto.randomBytes(1024 * 1024)).then(() => {
                let aborted = false;
                const req = http.post("/abort-error").attach("post-file", largeFile);
                req.on("progress", (event) => {
                    if (aborted || !event.total || event.loaded < event.total / 3) return;
                    aborted = true;
                    setImmediate(() => {
                        req.abort();
                        done();
                    });
                });
                req.end(() => { /* aborted */ });
            }, done);
        });
    });
});
