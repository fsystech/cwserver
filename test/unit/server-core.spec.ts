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

// The bare application core (lib/server-core.ts), without the cwserver layer on top.
import 'mocha';
import expect from 'expect';
import { connect, type AddressInfo } from 'net';
import { App, IApplication } from '../../lib/server-core';
import { Session } from '../../lib/session';
import { expectThrow, expectReject } from '../support/assert';
import { Context, type CtxRender } from '../../lib/context';

/** Records the app's error events and answers 500, so no error goes unhandled. */
function collectErrors(app: IApplication): string[] {
    const errors: string[] = [];
    app.on("error", (req: any, res: any, err: any) => {
        errors.push(err instanceof Error ? err.message : String(err));
        if (!res.headersSent) res.statusCode = 500;
        res.end();
    });
    return errors;
}

/** Starts `app` on a free port and returns its base URL. */
function start(app: IApplication): Promise<string> {
    return new Promise((resolve) => {
        app.listen(0, () => {
            const { port } = app.httpServer.address() as AddressInfo;
            resolve(`http://localhost:${port}`);
        });
    });
}

describe("server core (App)", () => {
    let app: IApplication;

    afterEach(async () => {
        if (app && app.isRunning) await app.shutdownAsync();
    });

    it("validates handler registration", () => {
        app = App();
        expectThrow(() => app.prerequisites("x" as any));
        expectThrow(() => app.use(1 as any));
        expectThrow(() => app.use("/a", "x" as any));
        expectThrow(() => app.use("/:a", () => void 0));
    });

    it("runs prerequisites, routes and middlewares in order", async () => {
        app = App();
        const errors = collectErrors(app);
        const order: string[] = [];
        app.prerequisites((req, res, next) => { order.push("pre"); next(); })
            .use("/skip", (req, res) => { order.push("wrong"); res.status(200).end(); })
            .use("/api/*", (req, res, next) => { order.push("route"); next(); }, true)
            .use((req, res) => { order.push("mw"); res.status(200).end("done"); });
        const base = await start(app);
        const res = await fetch(`${base}/api/x`);
        expect(errors).toEqual([]);
        expect(await res.text()).toBe("done");
        expect(order).toEqual(["pre", "route", "mw"]);
    });

    it("emits errors from every stage", async () => {
        app = App(false); // production: contexts are dropped when the response closes
        const errors = collectErrors(app);
        app.use("/throw", () => { throw new Error("route threw"); })
            .use("/next-error", (req, res, next) => next(new Error("route passed")))
            .use("/pass", (req, res, next) => next());
        const base = await start(app);

        await fetch(`${base}/throw`);
        await fetch(`${base}/next-error`);
        await fetch(`${base}/pass`); // no middleware answers: "No route matched"

        const mw = App(false);
        const mwErrors = collectErrors(mw);
        mw.use(() => { throw new Error("middleware threw"); });
        const mwBase = await start(mw);
        await fetch(`${mwBase}/any`);
        await mw.shutdownAsync();

        const pre = App();
        const preErrors = collectErrors(pre);
        pre.prerequisites(() => { throw new Error("prerequisite threw"); });
        const preBase = await start(pre);
        await fetch(`${preBase}/any`);
        await pre.shutdownAsync();

        errors.push(...mwErrors, ...preErrors);
        expect(errors).toEqual(expect.arrayContaining([
            "route threw", "route passed", "No route matched", "middleware threw", "prerequisite threw"
        ]));
    });

    it("sends application headers when asked", async () => {
        app = App();
        const errors = collectErrors(app);
        app.setSendAppInformation(true);
        app.use((req, res) => res.status(200).end());
        const base = await start(app);
        const res = await fetch(base);
        expect(errors).toEqual([]);
        expect(res.headers.get("x-powered-by")).toBe("fsys.tech");
    });

    it("clears handlers and refuses to stop twice", async () => {
        app = App();
        app.use(() => void 0).prerequisites((req, res, next) => next()).use("/r", () => void 0);
        app.clearHandler();
        app.clearHandler();
        await start(app);
        expectThrow(() => app.listen(0));
        await app.shutdownAsync();
        await expectReject(() => app.shutdownAsync());
    });

    it("rejects shutdown when closing the HTTP server fails", async () => {
        app = App();
        await start(app);
        const server: any = app.httpServer;
        const close = server.close.bind(server);
        server.close = (cb: (err?: Error) => void) => {
            cb(new Error("close failed"));
            return close();
        };
        await expectReject(() => app.shutdownAsync());
    });
});

describe("module-load configuration", () => {

    /** Loads a fresh copy of a lib module with temporary environment variables. */
    function loadFresh<T>(modulePath: string, env: Record<string, string | undefined>): T {
        const resolved = require.resolve(modulePath);
        const saved: Record<string, string | undefined> = {};
        for (const key of Object.keys(env)) {
            saved[key] = process.env[key];
            if (env[key] === undefined) delete process.env[key];
            else process.env[key] = env[key];
        }
        const cached = require.cache[resolved];
        delete require.cache[resolved];
        try {
            return require(resolved);
        } finally {
            if (cached) require.cache[resolved] = cached;
            for (const key of Object.keys(saved)) {
                if (saved[key] === undefined) delete process.env[key];
                else process.env[key] = saved[key];
            }
        }
    }

    it("reads CW_TRUST_PROXY", () => {
        const cases: Array<[string | undefined, string]> = [
            ["true", "all"], ["1", "all"], ["false", "none"], ["0", "none"], [" Auto ", "auto"], [undefined, "auto"]
        ];
        for (const [value, mode] of cases) {
            const mod: any = loadFresh('../../lib/network-utils', { CW_TRUST_PROXY: value });
            expect(mod.getTrustProxy()).toBe(mode);
        }
    });

    it("reads the response tuning variables", () => {
        const mod: any = loadFresh('../../lib/response', {
            COMPRESSION_THRESHOLD: "1024",
            DEFAULT_MAX_MEMORY_COMPRESS_SIZE: "2048",
            DEFAULT_BROTLI_QUALITY: "5"
        });
        expect(mod).toBeDefined();
        loadFresh('../../lib/response', {
            COMPRESSION_THRESHOLD: "x", DEFAULT_MAX_MEMORY_COMPRESS_SIZE: "x", DEFAULT_BROTLI_QUALITY: "99"
        });
    });

    it("reads DEFAULT_CONTENT_COMPRESSION", () => {
        expect(loadFresh('../../lib/request', { DEFAULT_CONTENT_COMPRESSION: "br" })).toBeDefined();
    });
});

describe("session without data", () => {
    it("returns undefined for nested data once cleared", () => {
        const s = new Session();
        s.clear();
        expect(s.getData("a", "b")).toBeUndefined();
        expect(s.getData("a")).toBeUndefined();
    });
});

describe("response status default", () => {
    it("answers 200 when a handler ends without setting a status", async () => {
        // Regression: Response.statusCode read 0 when unset and Node threw "Invalid status code: 0".
        const app = App();
        const errors = collectErrors(app);
        app.use((req, res) => res.end("ok"));
        const base = await start(app);
        try {
            const res = await fetch(base);
            expect(res.status).toBe(200);
            expect(await res.text()).toBe("ok");
            expect(errors).toEqual([]);
        } finally {
            await app.shutdownAsync();
        }
    });
});

describe("response status default", () => {
    it("answers 200 when a handler ends without setting a status", async () => {
        // Regression: Response.statusCode read 0 when unset and Node threw "Invalid status code: 0".
        const app = App();
        const errors = collectErrors(app);
        app.use((req, res) => res.end("ok"));
        const base = await start(app);
        try {
            const res = await fetch(base);
            expect(res.status).toBe(200);
            expect(await res.text()).toBe("ok");
            expect(errors).toEqual([]);
        } finally {
            await app.shutdownAsync();
        }
    });
});

describe("regressions", () => {
    it("keeps a Set-Cookie header that was set as a plain string", async () => {
        const app = App();
        const errors = collectErrors(app);
        app.use((req, res) => {
            res.setHeader("Set-Cookie", "first=1");
            res.cookie("second", "2", { path: "/" });
            res.status(200).end();
        });
        const base = await start(app);
        try {
            const res = await fetch(base);
            const cookies = res.headers.getSetCookie();
            expect(cookies.some(c => c.startsWith("first=1"))).toBe(true);
            expect(cookies.some(c => c.startsWith("second=2"))).toBe(true);
            expect(errors).toEqual([]);
        } finally {
            await app.shutdownAsync();
        }
    });
});

describe("context lifetime", () => {
    const ctxOf = (req: any, res: any) => new Context(null as any, req, res);
    let app: IApplication;

    afterEach(async () => {
        if (app && app.isRunning) await app.shutdownAsync();
    });

    it("keeps writing after the headers are sent", async () => {
        app = App();
        app.use((req, res) => {
            const ctx = ctxOf(req, res);
            ctx.write("a");
            expect(ctx.isDisposed).toBe(false);
            ctx.write("b");
            ctx.write("c");
            res.end();
        });
        expect(await (await fetch(await start(app))).text()).toBe("abc");
    });

    it("answers every pipelined request", async () => {
        app = App();
        app.use((req, res) => {
            const ctx = ctxOf(req, res);
            if (req.path === "/slow") {
                setTimeout(() => ctx.json({ path: "/slow" }), 50);
                return;
            }
            // the response has no socket yet: "/slow" is still using it
            expect(res.socket).toBeNull();
            ctx.json({ path: req.path });
        });
        const { port } = new URL(await start(app));
        const text = await new Promise<string>((resolve, reject) => {
            let data = "";
            const socket = connect(Number(port), "localhost", () => {
                socket.write("GET /slow HTTP/1.1\r\nHost: x\r\n\r\nGET /fast HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n");
            });
            socket.on("data", chunk => data += chunk);
            socket.on("error", reject);
            socket.on("close", () => resolve(data));
        });
        expect(text).toContain('{"path":"/slow"}');
        expect(text).toContain('{"path":"/fast"}');
    });

    it("is disposed once the client disconnects", async () => {
        app = App();
        const closed = new Promise<boolean[]>((resolve) => {
            app.use((req, res) => {
                const ctx = ctxOf(req, res);
                const before = ctx.isDisposed;
                res.once("close", () => resolve([before, ctx.isDisposed, res.isAlive]));
                client.destroy();
            });
        });
        const { port } = new URL(await start(app));
        const client = connect(Number(port), "localhost", () => client.write("GET / HTTP/1.1\r\nHost: x\r\n\r\n"));
        client.on("error", () => void 0);
        expect(await closed).toEqual([false, true, false]);
    });

    it("can be disposed twice", async () => {
        app = App();
        app.use((req, res) => {
            const ctx = ctxOf(req, res);
            ctx.json({ ok: true });
            res.once("close", () => {
                expect(ctx.dispose()).toBeDefined();
                expect(ctx.dispose()).toBeUndefined();
            });
        });
        expect((await fetch(await start(app))).status).toBe(200);
    });

    it("reports a compression failure while the client is connected", async () => {
        app = App();
        let reported: Error = null as any;
        app.use((req, res: any) => res._onCompressionError(new Error("pipeline failed"), (err: Error) => { reported = err; }));
        expect((await fetch(await start(app))).status).toBe(500);
        expect(reported).toBeInstanceOf(Error);
    });

    it("shuts down while a request is still open", async () => {
        app = App();
        const open = new Promise<void>(resolve => app.use(() => resolve()));
        const { port } = new URL(await start(app));
        const client = connect(Number(port), "localhost", () => client.write("GET / HTTP/1.1\r\nHost: x\r\n\r\n"));
        client.on("error", () => void 0);
        await open;
        await app.shutdownAsync();
        expect(app.isRunning).toBe(false);
    });

    it("sends the byte length of multi-byte string bodies", async () => {
        app = App();
        app.use((req, res) => req.path === "/json" ? res.json({ v: "é漢😀" }) : res.send("é漢😀"));
        const base = await start(app);
        const text = await fetch(base);
        expect(text.headers.get("content-length")).toBe("9");
        expect(await text.text()).toBe("é漢😀");
        expect(await (await fetch(base + "/json")).json()).toEqual({ v: "é漢😀" });
    });
});

describe("context next", () => {
    const create = (render?: CtxRender, next: any = () => { }) => {
        const res: any = { isAlive: true, dispose: () => { } };
        const req: any = { id: "1", dispose: () => { } };
        return new Context(null as any, req, res, next, render);
    };

    it("passes the code, context, next handler and transfer flag to the render function", () => {
        const calls: any[][] = [];
        const next = () => { };
        const ctx = create((...args) => { calls.push(args); }, next);

        ctx.next(404, true);

        expect(calls.length).toBe(1);
        expect(calls[0][0]).toBe(404);
        expect(calls[0][1]).toBe(ctx);
        expect(calls[0][2]).toBe(next);
        expect(calls[0][3]).toBe(true);
    });

    it("calls an assigned handler instead of the render function", () => {
        let rendered = 0, code: number | undefined;
        const ctx = create(() => { rendered++; });

        ctx.next = (c) => { code = c; };
        ctx.next(500);

        expect(code).toBe(500);
        expect(rendered).toBe(0);
    });

    it("ignores a captured next once the context is disposed", () => {
        let rendered = 0, warned = 0;
        const ctx = create(() => { rendered++; });
        const next = ctx.next;
        ctx.dispose();

        const warn = console.warn;
        console.warn = () => { warned++; };
        try { next(404); } finally { console.warn = warn; }

        expect(rendered).toBe(0);
        expect(warned).toBe(1);
    });

    // A function stored on each context made finished requests survive garbage collection (see Context.next)
    it("does not store a function per context", () => {
        const render = () => { }, next = () => { };
        const functions = (ctx: Context) => Object.values(ctx).filter(v => typeof v === "function");
        const ctx = create(render, next);
        ctx.next(200);

        expect(functions(ctx).length).toBe(2);
        expect(functions(ctx).every(fn => fn === render || fn === next)).toBe(true);
    });
});
