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

// Routing, controller registration and the session (login) flow.
import 'mocha';
import expect from 'expect';
import * as cwserver from '../../index';
import type { IContext } from '../../lib/context';
import { IRequestParam, getRouteInfo, ILayerInfo, getRouteMatcher, pathToArray } from '../../lib/app-router';
import { http, state, url } from '../support/server';
import { expectThrow, expectType } from '../support/assert';

describe("routing", () => {

    it("validates route definitions", () => {
        expectThrow(() => getRouteMatcher("/nobody/"));
        expectThrow(() => getRouteMatcher("/*/nobody/*"));
        expectThrow(() => getRouteMatcher("/nobody/*/:id"));
        expect(getRouteMatcher("/nobody/*").replace("/nobody/*")).toBeDefined();

        const router: ILayerInfo<string>[] = [];
        expect(getRouteInfo("", router, "ANY")).toBeUndefined();
        router.push({
            method: "GET", handler: "", route: "/test/*",
            pathArray: "/test/*".split("/"), routeMatcher: getRouteMatcher("/test/*")
        });
        expect(getRouteInfo("", router, "ANY")).toBeUndefined();
        router.push({ method: "GET", handler: "", route: "/vertual/*", pathArray: [], routeMatcher: void 0 });
        expect(getRouteInfo("/vertual/test/body", router, "GET")).toBeUndefined();

        router.length = 0;
        router.push({
            method: "GET", handler: "", route: "/test/:id/zoo/ticket/*",
            pathArray: "/test/:id/zoo/ticket/*".split("/"),
            routeMatcher: getRouteMatcher("/test/:id/zoo/ticket/*")
        });
        expect(getRouteInfo("/test/1/zoo/ticket/nothing/todo", router, "GET")).toBeDefined();
        expect(pathToArray("/vertual/test/body", [])).not.toBeInstanceOf(Error);
        expect(pathToArray("dfa/", [])).not.toBeInstanceOf(Error);
    });

    it("matches /task/:id/*", async () => {
        const res = await http.get("/task/1/test_request/next");
        expect(res.status).toBe(200);
        expectType(res.header["content-type"], "application/json");
        expect(res.body.servedFrom).toEqual("/task/:id/*");
        expect(res.body.q.query.id).toEqual("1");
        expect(res.body.q.match).toContain("test_request");
    });

    it("matches /dist/*", async () => {
        const res = await http.get("/dist/");
        expect(res.status).toBe(200);
        expect(res.body.servedFrom).toEqual("/dist/*");
    });

    it("does not match extra segments after /user/:id/settings", async () => {
        expect((await http.get("/user/10/settings/100")).status).toBe(404);
    });

    it("does not match /test-c/:id with extra or missing segments", async () => {
        expect((await http.get("/test-c/10/df/a")).status).toBe(404);
        expect((await http.get("/test-c/")).status).toBe(404);
    });

    it("serves a catch-all /* route and removes it", async () => {
        const route = "/*";
        state.appUtility.controller.any(route, async (ctx: IContext, routeParam?: IRequestParam) => {
            return ctx.res.json({ reqPath: ctx.path, servedFrom: "/*", q: routeParam });
        });
        state.appUtility.controller.sort();
        const res = await http.get("/test-c/zxy");
        expect(state.appUtility.controller.remove(route)).toEqual(true);
        expect(state.appUtility.controller.remove("/_NOP_/")).toEqual(false);
        expect(res.status).toBe(200);
        expect(res.body.servedFrom).toEqual("/*");
    });

    it("matches /test-any/* for any method", async () => {
        const res = await http.get("/test-any/param/go");
        expect(res.status).toBe(200);
        expect(res.body.servedFrom).toEqual("/test-any/*");
        expect(res.body.q.match).toContain("param");
    });

    it("answers HEAD requests", async () => {
        expect((await http.head("/test-head")).status).toBe(200);
    });

    it("answers 404 for an XMLHttpRequest GET to a POST-only route", async () => {
        const res = await http.get("/post")
            .query(JSON.stringify({ name: "rajibs" }))
            .set("x-requested-with", "XMLHttpRequest");
        expect(res.status).toBe(404);
    });
});

describe("controller registration", () => {
    const invoke = async (ctx: IContext) => {
        ctx.res.writeHead(200, { "Content-Type": "text/plain" });
        ctx.res.end("Hello test-controller");
        return ctx.next(200);
    };

    it("rejects duplicate routes across get / post / any", () => {
        const c = state.appUtility.controller;
        c.get("/test-controller", invoke).post("/test-controller", invoke).any("/any-controller", invoke);
        expectThrow(() => c.get("/test-controller", invoke));
        expectThrow(() => c.post("/test-controller", invoke));
        expectThrow(() => c.post("/any-controller", invoke));
        expectThrow(() => c.any("/test-controller", invoke));

        c.get("/get-test-controller", invoke).post("/post-test-controller", invoke);
        expectThrow(() => c.get("/get-test-controller", invoke));
        expectThrow(() => c.post("/post-test-controller", invoke));
        expectThrow(() => c.any("/get-test-controller", invoke));
        expectThrow(() => c.any("/post-test-controller", invoke));

        c.any("/any-test-controller", invoke);
        expectThrow(() => c.any("/any-test-controller", invoke));
        expectThrow(() => c.get("/any-test-controller", invoke));
    });

    it("serves a registered controller", async () => {
        const res = await http.get("/test-controller");
        expect(res.status).toBe(200);
        expect(res.text).toBe("Hello test-controller");
    });

    it("refuses new views after initialization", () => {
        expectThrow(() => cwserver.registerView(async () => { /* too late */ }));
    });
});

describe("session", () => {
    const loginId = "rajib";

    it("authenticates and sets the session cookie", async () => {
        const res = await http.get("/authenticate").query({ loginId });
        expect(res.status).toBe(200);
        expectType(res.header["content-type"], "application/json");
        expect(res.body.userInfo.loginId).toEqual(loginId);
        expect(res.body.hash).toEqual(cwserver.Encryption.toMd5(loginId));
        state.authCookies = res.header["set-cookie"] as unknown as string[];
        expect(state.authCookies).toBeInstanceOf(Array);
    });

    it("reuses the existing session on a second login", async () => {
        const res = await http.get("/authenticate").query({ loginId });
        expect(res.status).toBe(200);
        expect(res.body.userInfo.loginId).toEqual(loginId);
    });

    it("recognises the authenticated user", async () => {
        const res = await http.get("/is-authenticate").query({ loginId });
        expect(res.status).toBe(200);
        expect(res.body.loginId).toEqual(loginId);
        expect(res.body.userData).toBeDefined();
    });

    it("rejects a different login id", async () => {
        expect((await http.get("/is-authenticate").query({ loginId: "other" })).status).toBe(401);
        expect((await http.get("/is-authenticate")).status).toBe(401);
    });

    it("redirects an authenticated user home", async () => {
        const res = await http.get("/authenticate");
        expect(res.status).toBe(200);
        expect(res.redirects).toContain(url("/"));
    });

    it("answers 401 to an anonymous client", async () => {
        expect((await http.anonymous("/authenticate")).status).toBe(401);
    });
});
