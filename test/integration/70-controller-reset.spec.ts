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

// Sign-out, default documents and tearing the routing table down.
// Runs last among the HTTP specs: the final test removes every handler.
import 'mocha';
import expect from 'expect';
import { http, server, state, url, withPatch, syncDefaultExt } from '../support/server';

describe("controller reset", () => {

    it("signs out and redirects home", async () => {
        const res = await http.get("/signout");
        expect(res.status).toBe(200);
        expect(res.redirects).toContain(url("/"));
    });

    it("answers 401 to sign-out without a session", async () => {
        expect((await http.get("/signout")).status).toBe(401);
    });

    it("finds config.defaultDoc without a default extension", async () => {
        try {
            await withPatch(server().config, { defaultDoc: ["index.html", "default.html"], defaultExt: "" }, async () => {
                syncDefaultExt();
                expect((await http.get("/")).status).toBe(200);
                expect((await http.get("/no-such-folder/")).status).toBe(404);
            });
        } finally {
            syncDefaultExt();
        }
    });

    it("answers 404 for unknown routes and methods", async () => {
        expect((await http.get("/app-errors")).status).toBe(404);
        expect((await http.del("/app-errors")).status).toBe(404);
        expect((await http.put("/app-errors")).status).toBe(404);
    });

    it("removes controllers", async () => {
        const c = state.appUtility.controller;
        expect(c.remove("/authenticate")).toEqual(true);
        expect(c.remove("/post")).toEqual(true);
        c.delete("/post-async/");
        c.delete();
        const res = await http.get("/response").query({ tasks: "gzip" });
        expect(res.status).toBe(404);
        expect((await http.get("/unknown")).status).toBe(404);
    });

    it("answers 500 when no handler is left", async () => {
        // A server without handlers can not route anything: the framework's default error handling answers 500.
        state.app.clearHandler();
        expect((await http.get("/response")).status).toBe(500);
    });
});
