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

// Response compression, the context API, error handling and production / API modes.
import 'mocha';
import expect from 'expect';
import { http, server, url, asProduction, withPatch } from '../support/server';
import { expectType } from '../support/assert';

const person = { name: 'rajibs', occupation: 'kutukutu', xname: 'rajibs', poccupation: 'kutukutu' };
const repeat = (n: number) => Array.from({ length: n }, () => ({ ...person }));

/** Posts `data` as a multipart field to /response?task=... with fetch (no automatic decoding issues). */
async function postResponse(task: string, data: any): Promise<Response> {
    const form = new FormData();
    form.append("data", JSON.stringify(data));
    return fetch(url(`/response?task=${task}`), { method: "POST", body: form });
}

/** Switches the server to API mode for the duration of `fn`. */
function asApiMode(fn: () => Promise<void>): Promise<void> {
    return withPatch(server() as any, { _isAPIMode: true }, fn);
}

describe("response", () => {

    describe("compression", () => {

        it("does not compress a small body", async () => {
            const res = await http.get("/response").query({ task: "gzip", data: JSON.stringify(person) });
            expect(res.status).toBe(200);
            expect(res.header["content-encoding"]).not.toBe("gzip");
        });

        it("gzips a medium body in memory", async () => {
            const res = await postResponse("gzip", repeat(120));
            expect(res.status).toBe(200);
            expect(res.headers.get("content-encoding")).toBe("gzip");
            await res.text();
        });

        it("gzips a large body as a stream", async () => {
            const res = await postResponse("gzip-stream", repeat(550));
            expect(res.status).toBe(200);
            expect(res.headers.get("content-encoding")).toBe("gzip");
            await res.text();
        });

        it("brotli-compresses a medium body in memory", async () => {
            const res = await postResponse("brotli", repeat(120));
            expect(res.status).toBe(200);
            expect(res.headers.get("content-encoding")).toBe("br");
            await res.text();
        });

        it("brotli-compresses a large body as a stream", async () => {
            const res = await postResponse("brotli-stream", repeat(550));
            expect(res.status).toBe(200);
            expect(res.headers.get("content-encoding")).toBe("br");
            await res.text();
        });

        it("picks the encoding from Accept-Encoding", async () => {
            const pick = async (enc?: string) => {
                const req = http.get("/ctx-api?task=accept-encoding");
                if (enc !== undefined) req.set("accept-encoding", enc);
                return (await req).body.encoding;
            };
            expect(await pick("gzip, br")).toBe("gzip");
            expect(await pick("br")).toBe("br");
            expect(await pick("identity")).toBeNull();
            expect(await pick("")).toBeNull();
        });

        it("reports compression pipeline errors", async () => {
            expect((await http.get("/ctx-api?task=compress-error")).status).toBe(500);
            expect((await http.get("/ctx-api?task=compress-callback-error")).status).toBe(500);
        });
    });

    describe("context API", () => {

        it("sends a bad request in debug mode", async () => {
            expect((await http.get("/ctx-api?task=bad-request-empty")).status).toBe(204);
            const json = await http.get("/ctx-api?task=bad-request-json");
            expect(json.body.bad).toBe(true);
        });

        // Regression: Response.statusCode used to read 0 when unset, so this crashed with
        // "Invalid status code: 0".
        it("sends a string bad request in debug mode", async () => {
            const text = await http.get("/ctx-api?task=bad-request-text");
            expect(text.text).toBe("bad text");
        });

        it("sends a generic 400 in production mode", async () => {
            await asProduction(async () => {
                const res = await http.get("/ctx-api?task=bad-request-json");
                expect(res.status).toBe(400);
                expect(res.body.bad).toBeUndefined();
            });
        });

        it("chooses the debug or production payload", async () => {
            expect((await http.get("/ctx-api?task=json-if-debug")).body.debug).toBe(true);
            await asProduction(async () => {
                expect((await http.get("/ctx-api?task=json-if-debug")).body.debug).toBe(false);
            });
        });

        it("sends html by default and refuses an undefined body", async () => {
            const res = await http.get("/ctx-api?task=send-undefined");
            expect(res.status).toBe(200);
            expectType(res.header["content-type"], "text/html");
        });

        it("transfers a request to another path", async () => {
            expect((await http.get("/ctx-api?task=redirect-transfer")).status).toBe(200);
        });

        it("refuses a non-error status without a path", async () => {
            expect((await http.get("/ctx-api?task=number-path")).body.ok).toBe(true);
        });

        it("ignores calls on a disposed context", async () => {
            expect((await http.get("/ctx-api?task=dispose")).body.disposed).toBe(true);
        });

        it("answers 404 for an unknown task", async () => {
            expect((await http.get("/ctx-api?task=unknown")).status).toBe(404);
        });
    });

    describe("errors", () => {

        it("answers 500 when the application throws", async () => {
            expect((await http.get("/app-error/")).status).toBe(500);
        });

        it("answers 500 when a controller throws", async () => {
            expect((await http.get("/controller-error")).status).toBe(500);
        });

        it("answers 500 from ctx.handleError()", async () => {
            expect((await http.get("/ctx-handle-error")).status).toBe(500);
        });

        it("answers 500 from server.passError()", async () => {
            expect((await http.get("/pass-error")).status).toBe(500);
        });

        it("answers 404 for direct access to an error page", async () => {
            expect((await http.get("/404")).status).toBe(404);
        });

        it("answers 500 when app.use() passes an error on", async () => {
            expect((await http.get("/app-pass-error-to-next")).status).toBe(500);
        });

        it("answers 500 for ctx.sendIfError()", async () => {
            expect((await http.get("/test-response-error")).status).toBe(500);
        });

        it("renders error pages for XMLHttpRequest in debug mode", async () => {
            const res = await http.get("/ctx-error?code=500").set("x-requested-with", "XMLHttpRequest");
            expect(res.status).toBe(500);
        });
    });

    describe("production mode", () => {

        it("hides internal errors behind a generic status", async () => {
            await asProduction(async () => {
                const res = await http.get("/ctx-error?code=500");
                expect(res.status).toBe(400);
                expect(res.text).not.toContain("Error");
            });
        });

        it("still renders the 404 page", async () => {
            await asProduction(async () => {
                expect((await http.get("/ctx-error?code=404")).status).toBe(404);
            });
        });

        it("answers XMLHttpRequest errors with a status only", async () => {
            await asProduction(async () => {
                const res = await http.get("/ctx-error?code=404").set("x-requested-with", "XMLHttpRequest");
                expect(res.status).toBe(404);
            });
        });

        it("does not leak details from addError() / passError()", async () => {
            await asProduction(async () => {
                const res = await http.get("/ctx-error?add=1&pass=1");
                expect(res.status).toBe(400);
                expect(res.text).not.toContain("added in production");
            });
        });

        it("normalizes an unknown status code to a generic 400", async () => {
            await asProduction(async () => {
                expect((await http.get("/ctx-error?code=499")).status).toBe(400);
            });
        });
    });

    describe("API mode", () => {

        it("answers every error with a status only", async () => {
            await asProduction(() => asApiMode(async () => {
                expect((await http.get("/ctx-api?task=mode")).body.isAPIMode).toBe(true);
                expect((await http.get("/ctx-error?code=404")).status).toBe(404);
                expect((await http.get("/ctx-error?code=401")).status).toBe(401);
                expect((await http.get("/no-such-page-in-api-mode")).status).toBe(404);
                expect((await http.get("/test-virtual/missing.js")).status).toBe(404);
            }));
        });
    });
});
