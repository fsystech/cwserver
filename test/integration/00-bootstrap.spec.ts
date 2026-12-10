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

// Creates the test project, initializes the (single) server instance and starts it.
import 'mocha';
import expect from 'expect';
import * as fs from 'fs';
import * as path from 'path';
import * as cwserver from '../../index';
import * as fsw from '../../lib/fsw';
import { getAppDir } from '../../lib/app-util';
import { appRoot, projectRoot, logDir, state } from '../support/server';
import { expectThrow, expectReject } from '../support/assert';

describe("bootstrap: project", () => {

    it("creates the test project from the template", () => {
        cwserver.createProjectTemplate({
            appRoot, projectRoot,
            allExample: false,
            force: true,
            isTest: true
        });
        expect(fs.existsSync(path.join(appRoot, projectRoot, "config", "app.config.json"))).toBe(true);
    });

    it("resolves the application directory with and without pkg", () => {
        process.pkg = Object.create(null);
        expect(getAppDir()).toBeDefined();
        delete process.pkg;
        expect(getAppDir()).toBeDefined();
    });
});

// Mocha runs a describe's own tests before its nested describes, so the phases are siblings.
describe("bootstrap: initilizeServer() rejects a bad setup", () => {
    {
        const badRoot = path.resolve(appRoot, "ewww");
        const badConfig = path.join(badRoot, "config", "app.config.json");

        it("hostInfo.root does not match the given project", async () => {
            await fsw.mkdirAsync(() => void 0, appRoot, "/ewww/config");
            fs.copyFileSync(path.join(appRoot, projectRoot, "config", "app.config.json"), badConfig);
            expectThrow(() => cwserver.initilizeServer(appRoot, "ewww"));
        });

        it("app.config.json is not valid JSON", async () => {
            expect(cwserver.App().version).toBeDefined();
            expect(new cwserver.Session()).toBeInstanceOf(cwserver.Session);
            expect(cwserver.parseCookie("cook=125;")).toBeDefined();
            fs.writeFileSync(badConfig, "INVALID_FILE");
            expectThrow(() => cwserver.initilizeServer(appRoot, "ewww"));
            await new Promise<void>((resolve) => {
                fsw.rmdir(path.join(badRoot, "nobody"), (err) => {
                    expect(err).toBeDefined();
                    resolve();
                }, (_e, next) => next());
            });
        });

        it("project root is missing", async () => {
            expectThrow(() => cwserver.initilizeServer(appRoot));
            await expectReject(async () => { cwserver.initilizeServer(appRoot); });
        });

        it("project root is missing while running under iisnode", () => {
            // Left set on purpose: it keeps the logger non-interactive until 90-utility clears it.
            process.env.IISNODE_VERSION = "iisnode";
            expectThrow(() => cwserver.initilizeServer(appRoot));
        });

        it("project root does not exist", () => {
            expectThrow(() => cwserver.initilizeServer(appRoot, `${projectRoot}_not_found`));
        });

        it("app.config.json does not exist", () => {
            expectThrow(() => cwserver.initilizeServer(appRoot, "/"));
        });
    }
});

describe("bootstrap: startup", () => {

    it("initializes the server", () => {
        if (fs.existsSync(logDir)) fsw.rmdirSync(logDir);
        state.appUtility = cwserver.initilizeServer(appRoot, projectRoot);
        expect(state.appUtility.public).toEqual(projectRoot);
        expect(state.appUtility.server.getAppConfigName()).toEqual("app.config.json");
        process.env.APP_CONFIG_NAME = "trade.config.json";
        expect(state.appUtility.server.getAppConfigName()).toEqual("trade.config.json");
        process.env.APP_CONFIG_NAME = "app.config.json";
    });

    it("refuses a second initialization", () => {
        expectThrow(() => cwserver.initilizeServer(appRoot, projectRoot));
    });

    it("initializes the application once", async function () {
        this.timeout(5000);
        state.app = await state.appUtility.initAsync();
        await expectReject(() => state.appUtility.initAsync());
    });

    it("listens and shuts down", (done) => {
        state.app.listen(state.appUtility.port, () => {
            state.appUtility.log.write(`[+] Server : http://localhost:${state.appUtility.port}`, cwserver.ConsoleColor.FgMagenta);
            state.app.shutdown((err) => {
                expect(err).toBeUndefined();
                done();
            });
        });
    });

    it("reports an error when shutting down a stopped server", (done) => {
        state.app.shutdown((err) => {
            expect(err).toBeInstanceOf(Error);
            done();
        });
    });

    it("listens again and refuses a second listen", (done) => {
        state.app.listen(state.appUtility.port, () => {
            expectThrow(() => state.app.listen(state.appUtility.port));
            state.listening = true;
            done();
        });
    });
});
