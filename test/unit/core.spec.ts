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

// Small building blocks: utilities, session, HTTP helpers, router, schema and the public index.
import 'mocha';
import expect from 'expect';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as cwserver from '../../index';
import * as fswModule from '../../lib/fsw';
import { Util, assert } from '../../lib/app-util';
import { BufferArray, toNumber, toString, toResponseTime, ResInfo } from '../../lib/app-static';
import { Session } from '../../lib/session';
import { HttpStatus } from '../../lib/http-status';
import { HttpCache } from '../../lib/http-cache';
import { parseCookie, parseUrl, escapePath, injectPrototype } from '../../lib/help';
import { getRouteMatcher, getRouteInfo, ILayerInfo } from '../../lib/app-router';
import { _mimeType, getMimeType, setMimeType, isValidExtension } from '../../lib/http-mime-types';
import defaultHeaders from '../../lib/default-headers';
import { FileInfoCacheHandler } from '../../lib/file-info';
import { schemaValidate, IProperties, Schema } from '../../lib/schema-validator';
import { injectIncomingOutgoing } from '../../lib/inject';
import { expectThrow } from '../support/assert';

describe("Util", () => {

    it("extends objects shallow and deep", () => {
        expect(Util.extend({ a: 1 }, { b: 2 })).toEqual({ a: 1, b: 2 });
        expect(Util.extend({ a: 1 }, { a: 3 })).toEqual({ a: 3 });
        expect(Util.extend({ n: { x: 1 } }, { n: { y: 2 }, z: 1 }, true)).toEqual({ n: { x: 1, y: 2 }, z: 1 });
        expect(Util.extend({}, () => ({ f: 1 }), true)).toEqual({ f: 1 });
        const unsafe = JSON.parse('{"__proto__":{"p":1},"constructor":1,"ok":1}');
        expect(Util.extend({}, unsafe)).toEqual({ ok: 1 });
        expect(Util.extend({}, unsafe, true)).toEqual({ ok: 1 });
        expectThrow(() => Util.extend("" as any, {}));
        expectThrow(() => Util.extend({}, "" as any));
        expectThrow(() => Util.extend("" as any, {}, true));
        expect(Util.clone({ a: { b: 1 } })).toEqual({ a: { b: 1 } });
    });

    it("checks types and errors", () => {
        expect(Util.isPlainObject({})).toBe(true);
        expect(Util.isPlainObject([])).toBe(false);
        expect(Util.isError(new Error())).toBe(true);
        expect(Util.isError("x")).toBe(false);
        expect(Util.isArrayLike([1])).toBe(true);
        expectThrow(() => Util.throwIfError(new Error("boom")));
        Util.throwIfError("not an error");
        expect(Util.guid()).toMatch(/[0-9a-f-]{36}/i);
        expect(Util.UUID()).toBeDefined();
    });

    it("parses and stringifies JSON without throwing", () => {
        expect(Util.JSON.stringify("{}")).toBeDefined();
        expect(Util.JSON.parse({ a: 1 })).toEqual({ a: 1 });
        expect(Util.JSON.parse('{"a":1}')).toEqual({ a: 1 });
        expect(Util.JSON.parse("{INVALID_JSON}")).toBeUndefined();
    });

    it("asserts conditions", () => {
        expectThrow(() => assert(false, "test"));
        expectThrow(() => assert("", "string"));
        assert("ok", "string");
        assert(1, "number");
    });

    it("compresses files and buffers", async () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cwserver-util-"));
        try {
            const src = path.join(tmp, "a.txt");
            fs.writeFileSync(src, "hello ".repeat(100));
            await Util.compressAsync(src, path.join(tmp, "a.gz"));
            await Util.compressAsync(Buffer.from("buffer"), path.join(tmp, "b.gz"));
            expect(fs.statSync(path.join(tmp, "a.gz")).size).toBeGreaterThan(0);
        } finally {
            fs.rmSync(tmp, { recursive: true, force: true });
        }
    });

    it("streams a gzip file to a response", async () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cwserver-util-"));
        try {
            const src = path.join(tmp, "a.txt");
            fs.writeFileSync(src, "gzip me");
            const { PassThrough } = await import('stream');
            const res: any = new PassThrough();
            res.status = () => res;
            const chunks: Buffer[] = [];
            res.on("data", (c: Buffer) => chunks.push(c));
            await Util.writeGzipStreamAsync(src, res);
            expect(Buffer.concat(chunks).length).toBeGreaterThan(0);
            const bad: any = new PassThrough();
            bad.status = () => bad;
            await expect(Util.writeGzipStreamAsync(path.join(tmp, "missing"), bad)).rejects.toBeDefined();
        } finally {
            fs.rmSync(tmp, { recursive: true, force: true });
        }
    });
});

describe("app-static", () => {

    it("buffers chunks until disposed", () => {
        const buff = new BufferArray();
        buff.push("Hello world");
        buff.push(Buffer.from("Hello world"));
        expect(buff.push([Buffer.from("a"), Buffer.from("b")])).toBe(2);
        expect(() => buff.push(["x" as any])).toThrow(TypeError);
        expect(buff.toString("utf-8")).toContain("Hello world");
        expect(buff.data).toBeInstanceOf(Buffer);
        expect(buff.length).toBeGreaterThan(0);
        buff.clear();
        expect(buff.length).toBe(0);
        buff.dispose();
        expectThrow(() => buff.length);
        expectThrow(() => buff.push("x"));
        expectThrow(() => buff.toString());
        buff.dispose();
    });

    it("converts values", () => {
        expect(toNumber(5)).toBe(5);
        expect(toNumber("$1,000.5")).toBe(1000.5);
        expect(toNumber("1e3")).toBe(1000);
        expect(toNumber(null)).toBe(0);
        expect(toNumber("abc")).toBe(0);
        expect(toString(1)).toBe("1");
        expect(toString(null)).toBe("");
        expect(toResponseTime()).toMatch(/GMT$/);
        // RFC 7231 HTTP-date in UTC (regression: Sunday printed as "Mon", July as "July", local time)
        expect(toResponseTime(Date.UTC(2020, 0, 5, 12, 0, 0))).toBe("Sun, 05 Jan 2020 12:00:00 GMT");
        expect(toResponseTime(new Date(Date.UTC(2021, 6, 1, 1, 2, 3)))).toBe("Thu, 01 Jul 2021 01:02:03 GMT");
        expect(new ResInfo()).toBeInstanceOf(ResInfo);
    });
});

describe("Session", () => {

    it("parses, queries and updates session data", () => {
        const session = new Session();
        expect(session.getData("roleId")).toBeUndefined();
        session.parse({ roleId: "Admin,User" });
        expect(session.getData("roleId")).toBeDefined();
        expect(session.getData("roleId", "unknown")).toBeUndefined();
        expect(session.toJson()).toBeDefined();
        expect(session.isInRole("Admin")).toBe(true);
        expect(session.isInRole("User")).toBe(true);

        session.updateData("testKey", { key: "ok" });
        expectThrow(() => session.updateData("roleId", { key: "ok" }));
        expectThrow(() => session.updateData("roles", { key: "ok" }));
        expect(session.getData("testKey", "key")).toBe("ok");
        expect(session.getData("xtestKey", "unknown")).toBeUndefined();

        session.clear();
        session.parse({ roleId: ["Admin"] });
        session.parse({ loginId: "admin", userData: { data: 1 } });
        expect(session.isInRole("Admin")).toBe(false);
        expect(session.userData).toBeDefined();
        expect(session.data).toBeDefined();
        session.parseUserData((d: any) => d);
        session.parseUserData((d: any) => d, "userData");
        session.updateRoleId("Admin");
        session.updateRoleId(["Users"]);

        session.clear();
        session.parse({ roleId: [] });
        expect(session.roleId).toBeNull();
        session.updateRoleId([]);
        expect(session.roleId).toBeNull();

        session.clear();
        expect(session.toJson()).toBeDefined();
        expect(session.isInRole("Admin")).toBe(false);
        session.isAuthenticated = false; // no-op without a session
        expect(session.isAuthenticated).toBeFalsy();
        expect(session.loginId).toBeUndefined();
        expect(session.userData).toBeUndefined();
        expect(session.ipPart).toBeUndefined();
        expect(session.roleId).toBeUndefined();

        session.parse(JSON.stringify({ loginId: "json" }));
        expect(session.loginId).toBe("json");
        session.clear();
    });

    it("rejects invalid input", () => {
        const session = new Session();
        expectThrow(() => session.parse("{"));
        expectThrow(() => session.parse(1));
        // role updates need an active session
        session.clear();
        expectThrow(() => session.updateRoleId(["none"]));
        session.clear(); // already cleared: no-op
        session.parse({ loginId: "x" });
        session.isAuthenticated = false;
        expect(session.isAuthenticated).toBe(false);
    });
});

describe("HTTP helpers", () => {

    it("describes status codes", () => {
        expectThrow(() => HttpStatus.isErrorCode("adz" as any));
        expectThrow(() => HttpStatus.isErrorCode(700));
        expectThrow(() => HttpStatus.getDescription(45510));
        expect(HttpStatus.getDescription(404)).toBeDefined();
        expect(HttpStatus.fromPath("result", 200)).toBe(200);
        expect(HttpStatus.fromPath("/result", 200)).toBe(200);
        expect(HttpStatus.fromPath("/404.html", 200)).toBe(404);
        expect(HttpStatus.fromPath("/999.html", 200)).toBe(200);
        expect(HttpStatus.getResInfo("/result", 0).isValid).toBe(false);
        expect(HttpStatus.isErrorFileName("404")).toBe(true);
        expect(HttpStatus.isErrorFileName("404_test")).toBe(false);
        expect(HttpStatus.isErrorFileName("201")).toBe(false);
        expect(HttpStatus.isErrorFileName("9077")).toBe(false);
        expect(HttpStatus.isValidCode(45510)).toBe(false);
        expect(HttpStatus.statusCode).toBeInstanceOf(Object);
    });

    it("reads cache validators", () => {
        const date = new Date().toUTCString();
        expect(HttpCache.getChangedHeader({ "if-modified-since": [date] } as any).sinceModify).toBeGreaterThan(0);
        expect(HttpCache.getChangedHeader({ "if-modified-since": "garbage" } as any).sinceModify).toBeFalsy();
        expect(HttpCache.isAcceptedEncoding({}, "gzip")).toBe(false);
    });

    it("parses cookies, URLs and paths", () => {
        expect(parseCookie(["a=1", "bad"])).toEqual({ a: "1" });
        expect(parseCookie("a=1; b=2")).toEqual({ a: "1", b: "2" });
        expect(parseCookie({})).toBeInstanceOf(Object);
        expect(escapePath()).toBe("");
        expect(escapePath(" a<b>%=& ")).toBe("ab");
        expect(parseUrl().pathname).toBeNull();
        const rel = parseUrl("/p?a=1&a=2&a=3&b=x#h");
        expect(rel.query.a).toEqual(["1", "2", "3"]);
        expect(rel.hash).toBe("#h");
        expect(rel.host).toBeNull();
        const abs = parseUrl("http://user:pw@example.com:8080/x?y=1");
        expect(abs.auth).toBe("user:pw");
        expect(abs.port).toBe("8080");
        expect(parseUrl("http://[bad").pathname).toBeNull();
        // the plain-path shortcut must agree with the URL parser, and never swallow dot segments
        for (const p of ["/", "/a", "/a/", "/a-b_c/x.min.js", "/a/../b", "/a/./b", "/.env", "/a//b", "/a b", "/%2e%2e/a", "/a?x=1", "/a#h", "/a\\b", "/é"]) {
            expect(parseUrl(p).pathname).toBe(new URL(p, "http://localhost").pathname);
        }
    });

    it("manages default headers", () => {
        defaultHeaders.addHeader("x-app-type", "Test");
        expect(defaultHeaders.getHeaders()["x-app-type"]).toBe("Test");
        defaultHeaders.deleteHeader("x-app-type");
        defaultHeaders.deleteHeader("x-not-set");
        defaultHeaders.clearHeader();
    });

    it("registers mime types", () => {
        expect(getMimeType("js")).toBeDefined();
        expect(isValidExtension("js")).toBe(true);
        expect(isValidExtension("no_such_ext")).toBe(false);
        setMimeType("cwtest", "application/x-cwtest");
        expect(getMimeType("cwtest")).toBe("application/x-cwtest");
        expectThrow(() => setMimeType("cwtest", "x"));
        // reloading an already populated registry is refused
        expectThrow(() => (_mimeType as any)._loadSync());
        // an empty mime-types.json is ignored
        const original = fswModule.readJsonSync;
        (fswModule as any).readJsonSync = (): any => null;
        try {
            (_mimeType as any)._loadSync();
        } finally {
            (fswModule as any).readJsonSync = original;
        }
    });

    it("caches file descriptions", async () => {
        const cache = new FileInfoCacheHandler();
        const here = path.resolve(__filename);
        const exists = await new Promise<boolean>((resolve) => cache.exists(here, (e) => resolve(e)));
        expect(exists).toBe(true);
        // the not-found cache is bounded
        for (let i = 0; i < 1030; i++) {
            await cache.statAsync(path.join(os.tmpdir(), `cwserver-missing-${i}`));
        }
        expect(cache.rmove(path.join(os.tmpdir(), "cwserver-missing-1029"))).toBe(true);
    });

    it("injects prototypes once", () => {
        class A { hello(): string { return "a"; } }
        class B { hello(): string { return "b"; } }
        injectPrototype(A, B);
        expect(new B().hello()).toBe("b");
        injectPrototype(A, B, true);
        expect(new B().hello()).toBe("a");
        injectIncomingOutgoing();
        injectIncomingOutgoing();
    });
});

describe("router", () => {

    it("rejects empty routes and matches paths", () => {
        expectThrow(() => getRouteMatcher(""));
        const matcher = getRouteMatcher("/a/*");
        expect(matcher.test("/a/b")).toBe(true);
        expect(matcher.test("/b")).toBe(false);

        const router: ILayerInfo<string>[] = [{
            method: "GET", handler: "h", route: "/u/:id/*",
            pathArray: "/u/:id/*".split("/"), routeMatcher: getRouteMatcher("/u/:id/*")
        }];
        const info = getRouteInfo("/u/7/x/y", router, "GET");
        expect(info?.requestParam?.query.id).toBe("7");
        expect(info?.requestParam?.match).toContain("x");
        // second lookup reuses the cached parameter indexes
        expect(getRouteInfo("/u/8/z", router, "GET")?.requestParam?.query.id).toBe("8");
        expect(getRouteInfo("/u/8/z", router, "POST")).toBeUndefined();
        // the fast path used to compare the first segment case-sensitively, unlike the regex
        const upper = getRouteInfo("/U/9/z", router, "GET");
        expect(upper?.requestParam?.query.id).toBe("9");
    });
});

describe("schema validator primitives", () => {
    const props: IProperties = {
        name: { type: "string", minLength: 2, description: "" },
        mode: { type: "string", minLength: 0, enum: ["a", "b"], description: "" },
        fixed: { type: "string", minLength: 0, const: "v1", description: "" },
        list: { type: "array", minLength: 1, description: "" },
        opt: { type: "number", minLength: 0, description: "" },
        obj: { type: "object", minLength: 0, description: "", properties: { x: { type: "number", minLength: 0, description: "" } } }
    } as any;
    const valid = () => ({ name: "ok", mode: "a", fixed: "v1", list: [1], obj: { x: 1 } });

    it("accepts a valid object and fills defaults", () => {
        const data: any = valid();
        schemaValidate("root", props, data, false);
        expect(data.opt).toBe(0);
    });

    it("rejects every kind of mismatch", () => {
        const bad: Array<Record<string, any>> = [
            { extra: 1 },
            { list: "x" },
            { name: 1 },
            { name: undefined },
            { name: "x" },
            { mode: "c" },
            { fixed: "v2" },
            { list: [] },
            { obj: { x: "1" } }
        ];
        for (const patch of bad) {
            expectThrow(() => schemaValidate("root", props, { ...valid(), ...patch }, false));
        }
    });

    // Regression: the scaffolded www config carried `staticFile.reValidate`, which schema.json
    // does not allow, so a project made by createProjectTemplate() refused to start.
    for (const rel of ["www/config/app.config.json", "test/app.config.json"]) {
        it(`the shipped project template config (${rel}) matches schema.json`, () => {
            const file = path.resolve(__dirname, "..", "..", "dist", "project_template", rel);
            const config = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
            Schema.Validate(config);
        });
    }
});

describe("public index", () => {

    it("exports the documented API", () => {
        const names = [
            "fsw", "Util", "parseCookie", "Streamer", "initilizeServer", "Encryption", "HttpCache",
            "registerView", "HttpMimeHandler", "socketInitilizer", "wsClient", "Session",
            "createProjectTemplate", "getBodyParser", "defaultHeaders", "getMimeType", "setMimeType",
            "HttpStatusCode", "getClientIp", "getPeerIp", "parseIp", "setTrustProxy", "getTrustProxy",
            "ConsoleColor", "Logger", "ShadowLogger", "LogTime", "SessionSecurity", "ServerEncryption",
            "App", "readAppVersion", "appVersion", "FileInfoCacheHandler", "FileDescription",
            "safeJsonStringify", "normalizeFormPayload", "safeJsonParse"
        ];
        for (const name of names) {
            expect((cwserver as any)[name]).toBeDefined();
        }
    });
});
