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

// The JS/CSS bundler (`/app/api/bundle/`), with and without its file and memory caches.
import 'mocha';
import expect from 'expect';
import * as request from 'superagent';
import { http, server, url, withPatch, withFullOptimization, retry } from '../support/server';

const ROUTE = "/app/api/bundle/";
const JS_FILES = `
    $virtual_vtest/socket-client.js,
    static/script/test-1.js,
    static/script/test-2.js|__owner__`;
const CSS_FILES = `
    static/css/test-1.css,
    static/css/test-2.css|__owner__`;

type Query = { g: string; ck: string; ct: string; rc?: string };

const js = (ck: string, files: string = JS_FILES): Query => ({ g: server().createBundle(files), ck, ct: "text/javascript", rc: "Y" });
const css = (ck: string): Query => ({ g: server().createBundle(CSS_FILES), ck, ct: "text/css", rc: "Y" });
const bundle = (q: Partial<Query>) => http.get(ROUTE).query(q);
const bundler = () => server().config.bundler;

/** Patches the bundler config for the duration of `fn`. */
const withBundler = (patch: Record<string, any>, fn: () => Promise<void>) => withPatch(bundler(), patch, fn);

describe("bundler", () => {

    describe("server file cache", () => {
        let eTag = "";
        let lastModified = "";

        it("bundles JS with gzip", async () => {
            const res = await bundle(js("bundle_test_js"));
            expect(res.status).toBe(200);
            expect(res.header["content-type"]).toBe("application/x-javascript; charset=utf-8");
            expect(res.header["content-encoding"]).toBe("gzip");
            eTag = res.header.etag;
            lastModified = res.header["last-modified"];
            expect(eTag).toBeDefined();
            expect(lastModified).toBeDefined();
        });

        it("serves the cached bundle file", async () => {
            const res = await bundle(js("bundle_test_js"));
            expect(res.status).toBe(200);
        });

        it("answers 304 for If-Modified-Since", async () => {
            const res = await retry(
                () => bundle(js("bundle_test_js")).set("if-modified-since", lastModified),
                r => r.status === 304
            );
            expect(res.status).toBe(304);
            expect(res.header["x-server-revalidate"]).toBe("true");
        });

        it("answers 304 for If-None-Match", async () => {
            const res = await retry(
                () => bundle(js("bundle_test_js")).set("if-none-match", eTag),
                r => r.status === 304
            );
            expect(res.status).toBe(304);
        });

        it("ignores a stale If-None-Match", async () => {
            const res = await bundle(js("bundle_test_js")).set("if-none-match", `"stale"`);
            expect(res.status).toBe(200);
        });

        it("bundles CSS with gzip", async () => {
            for (let i = 0; i < 2; i++) {
                const res = await bundle(css("bundle_test_css"));
                expect(res.status).toBe(200);
                expect(res.header["content-type"]).toBe("text/css");
                expect(res.header["content-encoding"]).toBe("gzip");
            }
        });

        it("bundles CSS with reValidate off", async () => {
            await withBundler({ reValidate: false }, async () => {
                const res = await bundle(css("bundle_test_css"));
                expect(res.status).toBe(200);
                expect(res.header.etag).toBeDefined();
            });
        });

        it("bundles JS without compression", async () => {
            await withBundler({ compress: false }, async () => {
                for (let i = 0; i < 2; i++) {
                    const res = await bundle(js("bundle_no_zip", `$virtual_vtest/socket-client.js, static/script/test-1.js`));
                    expect(res.status).toBe(200);
                    expect(res.header["content-encoding"]).toBeUndefined();
                }
            });
        });
    });

    describe("no server cache", () => {
        let lastModified = "";

        it("bundles JS with gzip", async () => {
            await withBundler({ fileCache: false, compress: true }, async () => {
                const res = await bundle(js("bundle_no_cache_js"));
                expect(res.status).toBe(200);
                expect(res.header["content-type"].toLowerCase()).toBe("application/javascript; charset=utf-8");
                lastModified = res.header["last-modified"];
                expect(lastModified).toBeDefined();
            });
        });

        it("answers 304 for If-Modified-Since", async function () {
            this.timeout(5000);
            await withBundler({ fileCache: false, compress: true }, async () => {
                const res = await retry(
                    () => bundle(js("bundle_no_cache_js")).set("if-modified-since", lastModified),
                    r => r.status === 304
                );
                expect(res.status).toBe(304);
                expect(res.header["x-server-revalidate"]).toBe("true");
            });
        });

        it("bundles JS without compression", async () => {
            await withBundler({ fileCache: false, compress: false }, async () => {
                const res = await bundle(js("bundle_test_js"));
                expect(res.status).toBe(200);
                expect(res.header["content-encoding"]).toBeUndefined();
            });
        });

        it("sends plain data to a client that does not accept gzip", async () => {
            await withBundler({ fileCache: false, compress: true }, async () => {
                const res = await bundle(js("bundle_test_js")).set("accept-encoding", "identity");
                expect(res.status).toBe(200);
                expect(res.header["content-encoding"]).toBeUndefined();
            });
        });

        it("skips an invalid If-Modified-Since header", async () => {
            const res = await request.get(url(ROUTE)).ok(() => true)
                .set("if-modified-since", "AAAZZZ").query(js("bundle_test_js"));
            expect(res.status).toBe(200);
        });
    });

    describe("full optimization (memory cache)", () => {
        let eTag = "";
        let lastModified = "";

        it("promotes the gzip bundle to memory and serves it from there", async () => {
            await withFullOptimization(async () => {
                await bundle(js("bundle_mem_js"));
                await bundle(js("bundle_mem_js"));
                const res = await bundle(js("bundle_mem_js"));
                expect(res.status).toBe(200);
                expect(res.header["x-served-from"]).toBe("mem-cache");
                eTag = res.header.etag;
                lastModified = res.header["last-modified"];
            });
        });

        it("answers 304 from memory for If-None-Match and If-Modified-Since", async () => {
            await withFullOptimization(async () => {
                expect((await bundle(js("bundle_mem_js")).set("if-none-match", eTag)).status).toBe(304);
                expect((await bundle(js("bundle_mem_js")).set("if-modified-since", lastModified)).status).toBe(304);
                // a stale ETag wins over If-Modified-Since
                const res = await bundle(js("bundle_mem_js"))
                    .set("if-none-match", `"stale"`).set("if-modified-since", lastModified);
                expect(res.status).toBe(200);
            });
        });

        it("keeps an uncompressed bundle in memory", async () => {
            await withFullOptimization(() => withBundler({ compress: false }, async () => {
                await bundle(js("bundle_mem_plain"));
                const res = await bundle(js("bundle_mem_plain"));
                expect(res.status).toBe(200);
                expect(res.header["x-served-from"]).toBe("mem-cache");
                expect(res.header["content-encoding"]).toBeUndefined();
            }));
        });
    });

    describe("errors", () => {

        it("answers 500 for a missing virtual file", async () => {
            await withBundler({ fileCache: true }, async () => {
                const res = await bundle(js("bundle_test_jsx", `$virtual_vtest/xsocket-client.js, static/script/test-1.js`));
                expect(res.status).toBe(500);
            });
        });

        it("answers 500 for an unknown virtual directory", async () => {
            await withBundler({ fileCache: false }, async () => {
                const res = await bundle(js("bundle_test_jsx", `$virtual_xvtest/socket-client.js, static/script/test-1.js`));
                expect(res.status).toBe(500);
            });
        });

        it("answers 500 for an unknown path token", async () => {
            await withBundler({ fileCache: false }, async () => {
                const res = await bundle(js("bundle_test_jsx", `$rootx/$public/static/script/test-1.js`));
                expect(res.status).toBe(500);
            });
        });

        it("refuses a file outside the application root", async () => {
            for (const fileCache of [true, false]) {
                await withBundler({ fileCache }, async () => {
                    const res = await bundle(js("bundle_escape", `../../../package.json`));
                    expect(res.status).toBe(500);
                });
            }
        });

        it("answers 404 for an unsupported content type", async () => {
            for (const fileCache of [true, false]) {
                await withBundler({ fileCache }, async () => {
                    const res = await bundle({ ...js("bundle_test_jsx"), ct: "text/plain" });
                    expect(res.status).toBe(404);
                });
            }
        });

        it("answers 404 for an unencrypted file list", async () => {
            for (const fileCache of [true, false]) {
                await withBundler({ fileCache }, async () => {
                    const res = await bundle({ g: "$virtual_vtest/socket-client.js", ck: "bundle_test_jsx", ct: "text/javascript" });
                    expect(res.status).toBe(404);
                });
            }
        });

        it("answers 404 when the query is missing", async () => {
            for (const fileCache of [true, false]) {
                await withBundler({ fileCache }, async () => {
                    expect((await http.get(ROUTE)).status).toBe(404);
                });
            }
        });
    });
});
