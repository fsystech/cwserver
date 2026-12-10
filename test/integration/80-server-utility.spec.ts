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

// Server-instance utilities that need the initialized server but no HTTP traffic:
// config validation, logging, schema validation and the file-system helpers.
import 'mocha';
import expect from 'expect';
import * as fs from 'fs';
import * as path from 'path';
import * as cwserver from '../../index';
import * as fsw from '../../lib/fsw';
import { Util } from '../../lib/app-util';
import { ServerEncryption } from '../../lib/server';
import { Schema, fillUpType, schemaValidate, IProperties } from '../../lib/schema-validator';
import { FileInfoCacheHandler, FileDescription } from '../../index';
import { server, appRoot, projectRoot, logDir, repoRoot, sleep } from '../support/server';
import { expectThrow, shouldNotError } from '../support/assert';

/** Runs `mutate` (which must throw) and restores the listed config keys afterwards. */
function expectConfigError(keys: string[], mutate: (cfg: Record<string, any>) => void): void {
    const cfg: Record<string, any> = server().config;
    const old: Record<string, any> = {};
    for (const k of keys) old[k] = cfg[k];
    try {
        expectThrow(() => mutate(cfg));
    } finally {
        for (const k of keys) cfg[k] = old[k];
    }
}

describe("server utility", () => {
    const configFile = path.resolve(appRoot, projectRoot, "config", "app.config.json");
    const freshConfig = (): Record<string, any> => Util.clone(fsw.readJsonSync(configFile) || {});

    it("handles session cookies and helpers", () => {
        const s = server();
        const old = s.config.session.cookie;
        s.config.session.cookie = "";
        expectThrow(() => s.parseSession({}, ""));
        s.config.session.cookie = old;
        expect(s.parseSession({}, "").isAuthenticated).toBeFalsy();
        expect(s.parseSession({}, "test=1;no-parse")).toBeInstanceOf(cwserver.Session);
        expect(s.parseSession({}, "_session=error")).toBeInstanceOf(cwserver.Session);
        expect(s.escape()).toBeDefined();
        expect(s.pathToUrl(`/${projectRoot}/test.png`)).toBeDefined();
        expect(s.pathToUrl(`${projectRoot}/test.png`)).toBeDefined();
        expectThrow(() => s.addMimeType("text", "text/plain"));
        expect(s.addMimeType("tmpl", "text/plain")).not.toBeInstanceOf(Error);
    });

    it("encrypts with the server key", () => {
        const enc = server().encryption;
        expect(enc.decrypt(enc.encrypt("rajib"))).toEqual("rajib");
        expect(enc.decryptFromHex(enc.encryptToHex("rajib"))).toEqual("rajib");
        expect(enc.decryptUri(enc.encryptUri("rajib"))).toEqual("rajib");
        expect(cwserver.Encryption.decrypt("", server().config.encryptionKey)).toEqual("");
    });

    it("validates the listener port and recreates the logger", () => {
        const s = server();
        const oldPort = s.config.hostInfo.port;
        s.config.hostInfo.port = 0;
        delete s.config.bundler.reValidate;
        try {
            expectThrow(() => s.implimentConfig(s.config));
            process.env.PORT = "8080";
            s.config.bundler.reValidate = true;
            expectThrow(() => s.implimentConfig(s.config));
        } finally {
            s.config.hostInfo.port = oldPort;
            s.config.bundler.reValidate = true;
        }
        s.config.isDebug = false;
        s.createLogger();
        s.config.isDebug = true;
        delete process.env.IISNODE_VERSION;
        s.createLogger();
        delete process.env.PORT;
        s.createLogger();
    });

    describe("config", () => {
        let untouched: Record<string, any>;

        before(() => {
            untouched = Util.clone(server().config);
        });

        after(() => {
            Util.extend(server().config, untouched);
        });

        it("validates config.database", () => {
            const s = server();
            expect(s.db.pg).toBeUndefined();
            const bad: any[] = [
                {},
                [{ module: "", path: "", dbConn: { database: "", password: "" } }],
                [{ module: "pgsql", path: "", dbConn: { database: "", password: "" } }],
                [{ module: "pgsql", path: "$rotex/$public/lib/pgslq.js", dbConn: { database: "", password: "" } }],
                [{ module: "pgsql", path: "$rote/$public/lib/pgslq.js", dbConn: { database: "sysdb", password: "" } }],
                [{ module: "pgsql", path: "$rote/$public/lib/pgslq.js", dbConn: { database: "sysdb", password: "xyz" } }]
            ];
            for (const database of bad) {
                expectConfigError(["database"], (cfg) => {
                    cfg.database = database;
                    s.initilize();
                });
                s.config.database = [];
            }

            shouldNotError(() => {
                s.updateEncryption();
                s.updateEncryption(new ServerEncryption(s.config.encryptionKey));
            });

            // the same module registered twice
            const dbModule = path.join(repoRoot, "dist", "project_template", "test", "db-module.js");
            const conn = { module: "dbContext", path: dbModule, dbConn: { database: "sysdb", password: "xyz" } };
            s.config.database = [conn, { ...conn }];
            expectThrow(() => s.initilize());
            s.config.database = [];
        });

        it("accepts error page overrides", () => {
            const s = server();
            shouldNotError(() => {
                const cfg = freshConfig();
                cfg.errorPage = {};
                s.implimentConfig(cfg);
                s.initilize();
            });
            shouldNotError(() => {
                s.config.errorPage = void 0;
                s.initilize();
            });
            shouldNotError(() => {
                s.config.errorPage = { "404": s.errorPage["404"], "500": "" };
                s.initilize();
            });
            expectConfigError(["errorPage"], (cfg) => {
                cfg.errorPage = [];
                s.initilize();
            });
            expectConfigError(["errorPage"], (cfg) => {
                cfg.errorPage = { "405": "g/nopx/404.html" };
                s.initilize();
            });
        });

        it("rejects missing or invalid keys", () => {
            const s = server();
            expectConfigError(["encryptionKey"], (cfg) => {
                cfg.encryptionKey = void 0;
                s.implimentConfig(cfg);
            });
            expectConfigError(["hiddenDirectory", "encryptionKey"], (cfg) => {
                cfg.hiddenDirectory = void 0;
                cfg.encryptionKey = "NEW_KEY";
                s.implimentConfig(cfg);
            });
            expectConfigError(["session"], (cfg) => {
                cfg.session = {};
                s.implimentConfig(cfg);
            });
            Util.extend(s.config, untouched);
            expectConfigError(["session", "encryptionKey"], (cfg) => {
                cfg.encryptionKey = "NEW_KEY";
                cfg.session = { key: "session", maxAge: {} };
                s.implimentConfig(cfg);
            });
            expectConfigError(["session", "encryptionKey", "cacheHeader", "isDebug"], (cfg) => {
                cfg.encryptionKey = "NEW_KEY";
                cfg.cacheHeader = void 0;
                cfg.session = { key: "session", maxAge: void 0 };
                cfg.isDebug = false;
                s.implimentConfig(cfg);
            });
        });

        it("resolves error page paths", () => {
            const s = server();
            expectThrow(() => s.getErrorPath(100));
            const oldConfigPages = Util.clone(s.config.errorPage);
            s.config.errorPage = {};
            expect(s.getErrorPath(500)).toBeDefined();
            expect(s.getErrorPath(402)).toBeUndefined();
            Util.extend(s.config.errorPage, oldConfigPages);
            expect(s.getErrorPath(500, true)).toBeDefined();
            const oldPages = Util.clone(s.errorPage);
            for (const prop in s.errorPage) delete s.errorPage[prop];
            expect(s.getErrorPath(500, true)).toBeUndefined();
            Util.extend(s.errorPage, oldPages);
        });

        it("parses maxAge and formats paths", () => {
            const s = server();
            for (const bad of ["10N", "AD", "D1MM", {}]) {
                expectThrow(() => s.parseMaxAge(bad));
            }
            for (const good of ["1H", "1M", "1MM", "1D"]) {
                expect(s.parseMaxAge(good)).toBeGreaterThan(0);
            }
            expectThrow(() => s.formatPath("$root/$public/lib.js"));
            expect(s.formatPath("root/public/lib.js")).toBeDefined();
        });
    });

    it("writes logs", function () {
        this.timeout(5000);
        server().log.log("log-test");
        server().log.info("log-info-test");
        server().log.dispose();

        let logger = new cwserver.Logger();
        expect(logger.isProduction).toBeFalsy();
        logger.log("log-test").info("log-test").success("log-test").error("log-test");
        expectThrow(() => logger.flush());
        logger.reset();
        logger.dispose();
        logger.dispose();

        logger = new cwserver.Logger(logDir, void 0, "+6", void 0, false);
        logger.write("test\r\n ");
        logger.reset();
        logger.dispose();

        logger = new cwserver.Logger(void 0, void 0, "+6", false);
        logger.write(cwserver.ConsoleColor.Cyan("User Interactive"));
        logger.dispose();

        logger = new cwserver.Logger(logDir, projectRoot, "+6", false, false, 100);
        logger.write("Logger Write Test....");
        expect(logger.flush()).toEqual(true);
        expect(logger.flush()).toEqual(false);
        logger.log({});
        for (const text of ["log-test", "log-test", "log-test ".repeat(10), "log-test ".repeat(13), "log-test"]) {
            logger.writeToStream(text);
        }
        logger.reset();
        logger.dispose();

        expect(cwserver.LogTime.dfo(0)).toEqual("01");
        expect(cwserver.LogTime.dfm(11)).toEqual("12");
        expect(cwserver.LogTime.dfm(8)).toEqual("09");

        logger = new cwserver.Logger(path.resolve("./log/n-log/"), "test-logger");
        logger.newLine();
        logger.dispose();
        logger = new cwserver.Logger(path.resolve("./log/n-log/"), "test-logger", undefined, false, true);
        logger.info("Test-info").newLine();
        logger.success("Success message..");
        logger.error("Error message..");
        logger.log(Buffer.from("Test buffer..."));
        logger.writeBuffer("Buffer Test...");
        logger.dispose();

        const slogger = new cwserver.ShadowLogger();
        slogger.newLine();
        expect(slogger.isProduction).toBeTruthy();
        slogger.reset().writeToStream("");
        slogger.writeBuffer("Buffer Test...");
        slogger.write("hello").log("").info("").success("").error("").flush();
    });

    it("reads the app version", () => {
        expect(cwserver.readAppVersion()).toBeDefined();
        process.env.SCRIPT = "JS";
        expectThrow(() => cwserver.readAppVersion());
        process.env.SCRIPT = "TS";
        const pkg = path.join(repoRoot, "package.json");
        fs.renameSync(pkg, `${pkg}.bak`);
        try {
            fs.writeFileSync(pkg, "INVALID_JSON");
            expectThrow(() => cwserver.readAppVersion());
        } finally {
            fs.unlinkSync(pkg);
            fs.renameSync(`${pkg}.bak`, pkg);
        }
    });
});

describe("schema validator", () => {

    it("fills up default values per type", () => {
        expect(fillUpType("array")).toBeInstanceOf(Array);
        expect(fillUpType("number")).toEqual(0);
        expect(fillUpType("boolean")).toBeFalsy();
        expect(fillUpType("string")).toBeDefined();
        expect(fillUpType("object")).toBeInstanceOf(Object);
        expect(fillUpType()).toBeUndefined();
    });

    it("validates arrays of objects and primitives", () => {
        const props: IProperties = {
            session: {
                type: "array", minLength: 0, description: "", additionalProperties: true,
                items: {
                    type: "object",
                    properties: {
                        cookie: { type: "string", minLength: 1, description: "" },
                        isSecure: { type: "boolean", minLength: 1, description: "" }
                    }
                }
            },
            tags: { type: "array", minLength: 0, description: "", items: { type: "string" } }
        } as any;
        schemaValidate("root", props, { session: [{ cookie: "_session", isSecure: false }], tags: ["a"] }, true);
        expectThrow(() => schemaValidate("root", props, { session: [""], tags: [] }, true));
        expectThrow(() => schemaValidate("root", props, { session: [], tags: [1] }, true));
        schemaValidate("root", props, { session: [], tags: [] }, true);
    });

    it("validates app.config.json against schema.json", () => {
        const config: Record<string, any> = fsw.readJsonSync<any>(server().mapPath("/config/app.config.json"));
        expect(config).toBeInstanceOf(Object);
        const $schema = config.$schema;

        const invalid = (key: string, value: any) => {
            const old = config[key];
            config[key] = value;
            try {
                expectThrow(() => Schema.Validate(config));
            } finally {
                config[key] = old;
            }
        };

        invalid("$schema", void 0);
        config.$comment = "this config";
        Schema.Validate(config);

        invalid("staticFile", void 0);
        invalid("template", void 0);
        invalid("template", "");
        invalid("template", { ...config.template, cacheType: "MEMS" });
        invalid("template", { ...config.template, cache: "MEMS" });
        invalid("template", { ...config.template, addvalue: "" });
        invalid("liveStream", [1]);
        invalid("liveStream", {});
        invalid("isDebug", {});
        invalid("Author", "ME");
        invalid("defaultDoc", []);
        invalid("appName", "");
        expectThrow(() => Schema.Validate([] as any));
        config.$schema = $schema;

        const schemaPath = path.join(repoRoot, "schema.json");
        const moved = path.join(repoRoot, "schemas.json");
        fs.renameSync(schemaPath, moved);
        try {
            process.env.SCRIPT = "JS";
            expectThrow(() => Schema.Validate(config));
            process.env.SCRIPT = "TS";
            fs.writeFileSync(schemaPath, "{}");
            expectThrow(() => Schema.Validate(config));
            fs.writeFileSync(schemaPath, "INVALID_JSON");
            expectThrow(() => Schema.Validate(config));
        } finally {
            process.env.SCRIPT = "TS";
            if (fs.existsSync(schemaPath)) fs.unlinkSync(schemaPath);
            fs.renameSync(moved, schemaPath);
        }
    });
});

describe("file system helpers on the test project", () => {
    const root = path.resolve(appRoot, "ewww");
    const filePath = path.join(root, "config", "app.config.json");

    it("reads JSON, copies and removes directories", async function () {
        this.timeout(5000);
        fs.writeFileSync(filePath, JSON.stringify({ name: "FSys Tech Ltd." }));
        expect(await fsw.readJsonAsync(filePath)).toEqual({ name: "FSys Tech Ltd." });
        fs.writeFileSync(filePath, "INVALID_JSON");
        await expect(fsw.readJsonAsync(filePath)).rejects.toBeInstanceOf(Error);

        const cb = <T>(fn: (next: (err?: any, v?: T) => void) => void) =>
            new Promise<any>((resolve) => fn((err) => resolve(err)));
        const passthrough = (_e: any, next: () => void) => next();

        expect(await cb((next) => fsw.mkdir("", "", next, passthrough))).toBeInstanceOf(Error);
        expect(await cb((next) => fsw.mkdir(filePath, "", next, passthrough))).toBeInstanceOf(Error);
        expect(await cb((next) => fsw.copyDir(path.join(root, "noton"), path.resolve(appRoot, "cwww"), next, passthrough))).toBeInstanceOf(Error);
        expect(await cb((next) => fsw.copyDir(root, path.resolve(appRoot, "cwww"), next, passthrough))).toBeFalsy();
        expect(await cb((next) => fsw.mkdir(root, "/my.json", next, passthrough))).toBeInstanceOf(Error);
        expect(await cb((next) => fsw.copyFile(filePath, root, next, passthrough))).toBeInstanceOf(Error);
        expect(await cb((next) => fsw.copyFile(`${filePath}.not`, filePath, next, passthrough))).toBeInstanceOf(Error);
        expect(await cb((next) => fsw.copyFile(filePath, `${filePath}.not`, next, passthrough))).toBeFalsy();
        expect(await cb((next) => fsw.unlink(`${filePath}.not`, next))).toBeFalsy();
        expect(await cb((next) => fsw.rmdir(root, next, passthrough))).toBeFalsy();
    });

    it("caches file descriptions", async () => {
        const fromFile = path.resolve(appRoot, projectRoot, "config", "app.config.json");
        const cache = new FileInfoCacheHandler();
        const desc = await new Promise<any>((resolve) => cache.stat(fromFile, resolve));
        expect(desc).toBeInstanceOf(FileDescription);
        expect(cache.rmove(fromFile)).toBeTruthy();
        expect(cache.rmove(fromFile)).toBeFalsy();
    });

    it("walks, moves and rewrites files asynchronously", async function () {
        this.timeout(10000);
        for await (const p of await fsw.getFilesAsync(logDir)) {
            if (p) break;
        }
        let target: string | undefined;
        for await (const p of await fsw.getFilesAsync(server().mapPath("/web/"), true)) {
            if (p && !target) target = p;
        }
        expect(target).toBeDefined();
        await expect(fsw.opendirAsync("/testpx/")).rejects.toBeDefined();
        await expect(fsw.unlinkAsync("/testpx/")).rejects.toBeDefined();

        const tPath = path.resolve("./_test/");
        await fsw.mkdirAsync(() => void 0, tPath, "");
        expect(await fsw.existsAsync(target)).toBeTruthy();

        const moved = path.join(tPath, "test_file.log");
        await sleep(100);
        await fsw.moveFileAsync(target, moved);
        await fsw.moveFileAsync(moved, target);
        await expect(fsw.moveFileAsync(moved, target)).rejects.toBeDefined();
        await fsw.unlinkAsync(target);
        await fsw.writeFileAsync(target, "TEST_PART");
        await expect(fsw.writeFileAsync(path.join(moved, "web_file_no_file_test"), "TEST_PART")).rejects.toBeDefined();
        fsw.rmdirSync(tPath);
    });

    it("moves files with the callback API", async () => {
        const err = await new Promise<any>((resolve) => fsw.moveFile(`${logDir}/temp/nofile.lg`, "./", resolve, true));
        expect(err).toBeInstanceOf(Error);
        const large = server().mapPath("/web/large.bin");
        expect(fs.existsSync(large)).toBe(true);
        await new Promise<void>((resolve) => fsw.moveFile(large, `${large}.not`, () => resolve(), true));
        expect(fs.existsSync(large)).toBe(false);
    });
});
