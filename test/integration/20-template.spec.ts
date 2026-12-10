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

// Plain GET handling and the template engine (live, MEM and FILE caches).
import 'mocha';
import expect from 'expect';
import * as fs from 'fs';
import * as path from 'path';
import type { IContext } from '../../lib/context';
import { Util } from '../../lib/app-util';
import { TemplateCore, templateNext, CompilerResult } from '../../lib/app-template';
import {
    http, server, url, appRoot, projectRoot, withPatch, withFullOptimization, syncDefaultExt, sleep
} from '../support/server';
import { expectThrow, expectType } from '../support/assert';

/** Writes a file under the public directory for the duration of `fn`. */
async function withPublicFile(name: string, content: string, fn: () => Promise<void>): Promise<void> {
    const filePath = server().mapPath(name);
    expect(fs.existsSync(filePath)).toBe(false);
    fs.writeFileSync(filePath, content);
    try {
        await fn();
    } finally {
        fs.unlinkSync(filePath);
    }
}

describe("get", () => {

    it("serves the home page", async () => {
        const res = await http.get("/");
        expect(res.status).toBe(200);
        expectType(res.header["content-type"], "text/html");
    });

    it("sends cookies with every SameSite flavour", async () => {
        server().setSendAppInformation(true);
        const res = await http.get("/cookie");
        expect(res.status).toBe(200);
        expect((res.get("Set-Cookie") ?? []).length).toBeGreaterThan(3);
    });

    it("hides config.hiddenDirectory and $root", async () => {
        expect((await http.get("/lib/")).status).toBe(404);
        expect((await http.get("/$root/")).status).toBe(404);
    });

    it("sends a raw file", async () => {
        expect((await http.get("/get-file")).status).toBe(200);
    });

    it("redirects to the home page", async () => {
        const res = await http.get("/redirect");
        expect(res.status).toBe(200);
        expect(res.redirects).toContain(url("/"));
    });

    it("exercises the context API", async function () {
        this.timeout(5000);
        const res = await http.get("/test-context");
        expect(res.status).toBe(200);
        expect(res.body.done).toBe(true);
        process.env.TASK_TYPE = "TEST";
    });
});

describe("template engine", () => {
    const template = () => server().config.template;

    it("serves from the memory cache", async () => {
        await withPatch(template(), { cacheType: "MEM", cache: true }, async () => {
            for (let i = 0; i < 2; i++) {
                const res = await http.get("/");
                expect(res.status).toBe(200);
                expectType(res.header["content-type"], "text/html");
            }
        });
    });

    it("answers 404 from the memory cache for a missing page", async () => {
        await withPatch(template(), { cacheType: "MEM", cache: true }, async () => {
            expect((await http.get("/mem-cache-missing")).status).toBe(404);
        });
    });

    it("serves a script template from the memory cache", async () => {
        await withPatch(template(), { cacheType: "MEM", cache: true }, () =>
            withPublicFile("/mem_script.html", "{%\r\nvar x = 1;\r\n%}\r\n<p>{= x =}</p>\r\n", async () => {
                for (let i = 0; i < 2; i++) {
                    const res = await http.get("/mem_script");
                    expect(res.status).toBe(200);
                    expect(res.text).toContain("<p>1</p>");
                }
            }));
    });

    it("serves a plain html page with no cache", async () => {
        await withPatch(template(), { cacheType: "MEM", cache: false }, () =>
            withPublicFile("/no_template.html", "<h1>Hello World</h1>", async () => {
                const res = await http.get("/no_template");
                expect(res.status).toBe(200);
                expect(res.header["content-type"]).toBe("text/html; charset=UTF-8");
            }));
    });

    it("answers 500 for a template runtime error", async () => {
        await withPublicFile("/test.html", "{% ctx.server.transferRequest(); %}", async () => {
            const res = await http.get("/test");
            expect(res.status).toBe(500);
            expectType(res.header["content-type"], "text/html");
        });
    });

    it("answers 500 for a template runtime error from the FILE cache", async () => {
        await withPatch(template(), { cacheType: "FILE", cache: true }, () =>
            withPublicFile("/file_err.html", "{% ctx.server.transferRequest(); %}", async () => {
                expect((await http.get("/file_err")).status).toBe(500);
                expect((await http.get("/file_err")).status).toBe(500);
                const cache = server().mapPath("/file_err.html.cach");
                if (fs.existsSync(cache)) fs.unlinkSync(cache);
            }));
    });

    it("renders an error page that does not exist", async () => {
        const res = await http.get("/error/400");
        expect(res.status).toBe(400);
        expectType(res.header["content-type"], "text/html");
    });

    it("compresses a template response", async () => {
        await withPublicFile("/test.html", "{% isCompressed = true; %}\r\nHello world...", async () => {
            const res = await http.get("/test");
            expect(res.status).toBe(200);
            expect(res.header["content-encoding"]).toBe("gzip");
        });
    });

    it("answers 404 for an explicit extension when defaultExt is set", async () => {
        const res = await http.get("/index.html");
        expect(res.status).toBe(404);
        expectType(res.header["content-type"], "text/html");
    });

    it("answers 404 for an unknown page", async () => {
        expect((await http.get("/ksdafsfasbd")).status).toBe(404);
    });

    it("serves explicit extensions when defaultExt is disabled", async () => {
        try {
            await withPatch(server().config, { defaultExt: "" }, async () => {
                syncDefaultExt();
                expect((await http.get("/index.html")).status).toBe(200);
                expect((await http.get("/index")).status).toBe(404);
            });
        } finally {
            syncDefaultExt();
        }
    });

    it("creates and reuses the FILE template cache", async () => {
        await withPatch(template(), { cache: true, cacheType: "FILE" }, async () => {
            for (let i = 0; i < 2; i++) {
                const res = await http.get("/");
                expect(res.status).toBe(200);
                expectType(res.header["content-type"], "text/html");
            }
        });
    });

    it("recompiles the FILE cache when the source changes", async function () {
        this.timeout(5000);
        await withPatch(template(), { cache: true, cacheType: "FILE" }, async () => {
            const indexPath = server().mapPath("/index.html");
            const data = fs.readFileSync(indexPath, "utf8");
            await sleep(200);
            fs.writeFileSync(indexPath, `\r\n${data}\r\n`);
            const res = await http.get("/");
            expect(res.status).toBe(200);
        });
    });

    it("serves the FILE cache from memory with full optimization", async () => {
        await withPatch(template(), { cache: true, cacheType: "FILE" }, () =>
            withFullOptimization(async () => {
                await http.get("/");
                const res = await http.get("/");
                expect(res.status).toBe(200);
                expect(res.header["x-served-from"]).toBe("mem-cache");
            }));
    });

    it("compiles script templates read back from the FILE cache", async () => {
        await withPatch(template(), { cache: true, cacheType: "FILE" }, () =>
            withPublicFile("/cached_script.html", "{%\r\nvar a = 2;\r\n%}\r\n<b>{= a =}</b>\r\n", async () => {
                for (let i = 0; i < 2; i++) {
                    const res = await http.get("/cached_script");
                    expect(res.status).toBe(200);
                    expect(res.text).toContain("<b>2</b>");
                }
                const cache = server().mapPath("/cached_script.html.cach");
                if (fs.existsSync(cache)) fs.unlinkSync(cache);
            }));
    });

    it("compiles templates from source (TemplateCore)", function (done) {
        this.timeout(5000);
        expect(TemplateCore.isScriptTemplate("")).toBe(false);
        expectThrow(() => templateNext(Object.create(null), Object.create(null)));
        TemplateCore.compile(void 0, (params: CompilerResult): void => {
            expect(params.err).toBeInstanceOf(Error);
        }, server().createVimContext());

        const filePath = path.resolve(`${appRoot}/${projectRoot}/template/invalid.html`);
        const tasks: (() => void)[] = [];
        const forward = (): void => {
            const nextFunc = tasks.shift();
            if (!nextFunc) {
                if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
                return done();
            }
            return nextFunc();
        };
        const ctx: IContext = server().createContext(
            Object.create({ id: Util.UUID(), path: "/myfle.html" }), Object.create(null),
            (err?: any): void => { expect(err).not.toBeInstanceOf(Error); }
        );
        ctx.handleError = (err, next) => Util.isError(err) ? forward() : next();
        ctx.transferError = () => forward();
        const spublic = server().getPublic();
        const run = (src: string, before?: () => void) => tasks.push(() => {
            if (before) before();
            TemplateCore.run(ctx, spublic, src, () => forward());
        });

        run(`#extends /template/readme.htmls\r\n<impl-placeholder id>\r\nNO\r\n\n</impl-placeholder>`);
        run(`#attach /template/readme.html\r\n#attach /template/readme.html\n`);
        run(`#attach /template/readme.html\n#attach /template/readme.html\n`);
        run(`#attach invalid_attach`);
        run(`#extends \r\n<impl-placeholder id>\r\nNO\r\n</impl-placeholder>`);
        run(`#attach /template/readme.htmls \r\n<impl-placeholder id>\r\nNO\r\n</impl-placeholder>`);
        run(`#extends /template/invalid.html\r\n<impl-placeholder id>\r\nNO\r\n</impl-placeholder>`,
            () => fs.writeFileSync(filePath, "INVALID_FILE"));
        run(`#extends /template/invalid.html\r\n<impl-placeholder id>\r\nNO\r\n</impl-placeholder>`,
            () => fs.writeFileSync(filePath, "<placeholder id><placeholder/>"));
        run(`#extends /template/invalid.html\r\n<impl-placeholder id>\r\nNO\r\n</impl-placeholder>`,
            () => fs.writeFileSync(filePath, '<placeholder id=""><placeholder/>'));
        run(`/*{%*/var xy = 0;/*%}*/\n/*{%*/\nvar xy = 0;\n/*%}*/\n   <!--{%-->var xy = 0;<!--%}-->\n<!--{%-->\nvar xy = 0;\n<!--%}-->`);
        run(`#extends /template/invalid.html\r\n<impl-placeholder id="test">\r\nNO\r\n</impl-placeholder>`,
            () => fs.writeFileSync(filePath, '<placeholder id="test">\r\n</placeholder><script runat="template-engine">\r\nvar xy = 0;\r\n</script>{% ERROR %} {= NOPX =}\r\n\r\n\r\n'));
        // an extends chain that points at itself must stop at the depth limit
        run(`#extends /template/invalid.html\r\n<impl-placeholder id="a">x</impl-placeholder>`,
            () => fs.writeFileSync(filePath, '#extends /template/invalid.html\r\n<placeholder id="a"></placeholder>'));
        // a path that escapes the application root is refused
        run(`#extends /../../../outside.html\r\n<impl-placeholder id="a">x</impl-placeholder>`);
        forward();
    });
});
