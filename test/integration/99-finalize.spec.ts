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

// Shuts the server down and removes everything the integration specs created.
import 'mocha';
import expect from 'expect';
import * as fs from 'fs';
import * as cwserver from '../../index';
import * as fsw from '../../lib/fsw';
import { appRoot, logDir, state, sleep } from '../support/server';
import { expectThrow } from '../support/assert';

describe("finalize", () => {

    it("creates a production project with all examples", function () {
        this.timeout(5000);
        cwserver.createProjectTemplate({
            appRoot, projectRoot: "test_all",
            force: true, isTest: false, allExample: true
        });
        // the project exists now and force is not set
        expectThrow(() => cwserver.createProjectTemplate({ appRoot, projectRoot: "test_all" }));
    });

    it("shuts the application down", async function () {
        this.timeout(5000);
        await state.app.shutdownAsync();
        state.listening = false;
    });

    it("removes generated files", async function () {
        this.timeout(5000);
        expect(fsw.mkdirSync(logDir, "/test")).toBe(true);
        await sleep(1000);
        if (fs.existsSync(logDir)) fsw.rmdirSync(logDir);
        await new Promise<void>((resolve) => fsw.rmdir(appRoot, () => resolve(), (_e, next) => next()));
    });
});
