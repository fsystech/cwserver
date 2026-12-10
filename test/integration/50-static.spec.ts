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

// Static files (mime handler), virtual directories, live streaming, socket.io and echo.
import 'mocha';
import expect from 'expect';
import * as fs from 'fs';
import { io } from 'socket.io-client';
import * as cwserver from '../../index';
import { http, server, url, state, withPatch, withFullOptimization } from '../support/server';
import { expectType } from '../support/assert';

const staticFile = () => server().config.staticFile;

describe("static files", () => {
    let eTag = "";
    let lastModified = "";

    it("streams a live-stream extension as a plain file when liveStream is empty", async () => {
        await withPatch(server().config, { liveStream: [] }, async () => {
            const res = await http.get("/static-file/test.mp3");
            expect(res.status).toBe(200);
            expect(res.header["content-type"]).toBe("audio/mpeg");
            expect(res.header["content-length"]).toBeDefined();
        });
    });

    it("serves a gzip file from the server file cache", async () => {
        for (let i = 0; i < 2; i++) {
            const res = await http.get("/logo/logo.png");
            expect(res.status).toBe(200);
            expect(res.header["content-type"]).toBe("image/png");
            expect(res.header["content-encoding"]).toBe("gzip");
            eTag = res.header.etag;
            lastModified = res.header["last-modified"];
        }
    });

    it("answers 304 for If-None-Match and If-Modified-Since", async () => {
        let res = await http.get("/logo/logo.png").set("if-none-match", eTag);
        expect(res.status).toBe(304);
        expect(res.header["x-server-revalidate"]).toBe("true");
        res = await http.get("/logo/logo.png").set("if-modified-since", lastModified);
        expect(res.status).toBe(304);
        // a stale ETag wins over If-Modified-Since
        res = await http.get("/logo/logo.png").set("if-none-match", `"stale"`).set("if-modified-since", lastModified);
        expect(res.status).toBe(200);
    });

    it("answers 404 for a missing file and an unsupported extension", async () => {
        expect((await http.get("/logo/logos.png")).status).toBe(404);
        expect((await http.get("/logo/logo.zip")).status).toBe(404);
    });

    it("serves from the file system when the file cache is off", async () => {
        await withPatch(staticFile(), { fileCache: false }, async () => {
            let res = await http.get("/logo/logo.png");
            expect(res.status).toBe(200);
            expect(res.header["content-encoding"]).toBe("gzip");
            eTag = res.header.etag;
            res = await http.get("/logo/logo.png").set("if-none-match", eTag);
            expect(res.status).toBe(304);
        });
    });

    it("serves an uncompressed file when the client does not accept gzip", async () => {
        await withPatch(staticFile(), { fileCache: false }, async () => {
            const res = await http.get("/logo/logo.png").set("accept-encoding", "identity");
            expect(res.status).toBe(200);
            expect(res.header["content-encoding"]).toBeUndefined();
        });
    });

    it("skips compression below minCompressionSize", async () => {
        await withPatch(staticFile(), { minCompressionSize: 1024 * 1024 * 50 }, async () => {
            const res = await http.get("/logo/logo.png");
            expect(res.status).toBe(200);
            expect(res.header["content-encoding"]).toBeUndefined();
        });
    });

    it("gzips a pdf straight from the file", async () => {
        const filePath = server().mapPath("/test.pdf");
        fs.writeFileSync(filePath, "<h1>Hello World</h1>");
        try {
            await withPatch(staticFile(), { fileCache: false, compression: true }, async () => {
                const res = await http.get("/test.pdf");
                expect(res.status).toBe(200);
                expect(res.header["content-type"]).toBe("application/pdf");
                expect(res.header["content-encoding"]).toBe("gzip");
            });
        } finally {
            fs.unlinkSync(filePath);
        }
    });

    it("honours config.noCache with and without gzip", async () => {
        await withPatch(server().config, { noCache: ["png"] }, async () => {
            let res = await http.get("/logo/logo.png");
            expect(res.status).toBe(200);
            expect(res.header["content-encoding"]).toBe("gzip");
            res = await http.get("/logo/logo.png").set("accept-encoding", "identity");
            expect(res.status).toBe(200);
            expect(res.header["content-length"]).toBeDefined();
        });
    });

    it("serves favicon.ico", async () => {
        const res = await http.get("/favicon.ico");
        expect(res.status).toBe(200);
        expect(res.header["content-type"]).toBe("image/x-icon");
    });

    describe("full optimization (memory cache)", () => {

        it("promotes the gzip cache file to memory and answers from there", async () => {
            await withFullOptimization(async () => {
                await http.get("/logo/logo.png");
                await http.get("/logo/logo.png");
                let res = await http.get("/logo/logo.png");
                expect(res.status).toBe(200);
                expect(res.header["x-served-from"]).toBe("mem-cache");
                const tag = res.header.etag;
                res = await http.get("/logo/logo.png").set("if-none-match", tag);
                expect(res.status).toBe(304);
                res = await http.get("/logo/logo.png").set("if-modified-since", res.header["last-modified"] || new Date().toUTCString());
                expect(res.status).toBe(304);
                res = await http.get("/logo/logo.png").set("if-none-match", `"stale"`).set("if-modified-since", new Date().toUTCString());
                expect(res.status).toBe(200);
            });
        });

        it("keeps small uncompressed files in the raw cache", async () => {
            await withFullOptimization(() => withPatch(staticFile(), { fileCache: false }, async () => {
                for (let i = 0; i < 2; i++) {
                    const res = await http.get("/logo/logo.png").set("accept-encoding", "identity");
                    expect(res.status).toBe(200);
                    expect(Number(res.header["content-length"])).toBeGreaterThan(0);
                }
            }));
        });
    });
});

describe("virtual directories", () => {

    it("serves a server-managed virtual directory", async () => {
        const res = await http.get("/test-virtual/socket-client.js");
        expect(res.status).toBe(200);
        expectType(res.header["content-type"], "application/javascript");
        expect(res.header["content-encoding"]).toBe("gzip");
    });

    it("answers 404 for a missing file and an unknown extension", async () => {
        expect((await http.get("/test-virtual/socket-client.jsx")).status).toBe(404);
        expect((await http.get("/test-virtual/missing.js")).status).toBe(404);
        expect((await http.get("/test-virtual/socket-client.unknownext")).status).toBe(404);
    });

    it("serves a virtual directory with its own handler", async () => {
        const res = await http.get("/vtest/socket-client.js");
        expect(res.status).toBe(200);
        expect(res.header["content-encoding"]).toBe("gzip");
    });
});

describe("live stream", () => {

    it("streams a whole file", async () => {
        const res = await http.get("/web-stream/test.mp3");
        expect(res.status).toBe(200);
        expect(res.header["content-type"]).toBe("audio/mpeg");
    });

    it("streams a byte range", async () => {
        let res = await http.get("/web-stream/test.mp3").set("range", "bytes=0-");
        expect(res.status).toBe(206);
        expect(res.header["content-range"]).toBeDefined();
        res = await http.get("/web-stream/test.mp3").set("range", "bytes=0-99");
        expect(res.status).toBe(206);
        expect(res.header["content-length"]).toBe("100");
    });

    it("answers 404 for a missing file or extension", async () => {
        expect((await http.get("/web-stream/missing.mp3")).status).toBe(404);
        expect((await http.get("/web-stream/test.js")).status).toBe(404);
    });
});

describe("socket.io", () => {

    it("exposes the server events", async () => {
        const res = await http.get("/ws-server-event");
        expect(res.status).toBe(200);
        expect(res.body.server).toContain("test-msg");
    });

    it("sends and receives data", (done) => {
        const cookie = state.authCookies[0];
        const socket = io(url(""), {
            reconnection: true,
            transportOptions: {
                polling: { extraHeaders: { Cookie: cookie.substring(0, cookie.indexOf(";")) } }
            }
        });
        socket.on("connect", () => socket.emit("test-msg", { name: "rajibs" }));
        socket.on("on-test-msg", (data: { name: string }) => {
            socket.close();
            expect(data.name).toEqual("rajibs");
            done();
        });
    });
});

describe("echo", () => {

    it("pipes the request back to the client", async () => {
        const reqMd5 = cwserver.Encryption.toMd5("Test");
        const hex = cwserver.Encryption.utf8ToHex(reqMd5);
        const res = await http.post("/echo").set("Content-Type", "application/json").send(JSON.stringify({ hex }));
        expect(res.status).toBe(200);
        expect(res.body.hex).toEqual(hex);
        expect(cwserver.Encryption.hexToUtf8(res.body.hex)).toEqual(reqMd5);
    });
});
