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

import 'mocha';
import expect from 'expect';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as fsw from '../../lib/fsw';
import { expectThrow } from '../support/assert';

/** Promisifies a node-style callback API that reports `(err?, value?)`. */
function cb<T = any>(fn: (next: (err?: any, value?: T) => void) => void): Promise<{ err: any; value: T }> {
    return new Promise((resolve) => fn((err, value) => resolve({ err, value })));
}

const passthrough = (_err: any, next: () => void) => next();

describe("fsw (file system wrapper)", () => {
    let tmp: string;
    let file: string;

    beforeEach(() => {
        tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cwserver-fsw-"));
        file = path.join(tmp, "a.json");
        fs.writeFileSync(file, JSON.stringify({ a: 1 }));
    });

    afterEach(() => {
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    it("stats files", async () => {
        expect((await fsw.statAsync(file)).isFile()).toBe(true);
        const ok = await new Promise<any>((resolve) => fsw.stat(file, (err, st) => resolve({ err, st })));
        expect(ok.err).toBeFalsy();
        expect(ok.st.isFile()).toBe(true);
        const bad = await new Promise<any>((resolve) => fsw.stat(path.join(tmp, "missing"), (err) => resolve(err)));
        expect(bad).toBeInstanceOf(Error);
    });

    it("compares modification times", async () => {
        const other = path.join(tmp, "b.json");
        fs.writeFileSync(other, "{}");
        const past = new Date(Date.now() - 60_000);
        fs.utimesSync(file, past, past);
        expect(fsw.compareFileSync(other, file)).toBe(true);
        expect(fsw.compareFileSync(file, other)).toBe(false);
        expect(await fsw.compareFileAsync(other, file)).toBe(true);

        let res = await cb<boolean>((next) => fsw.compareFile(other, file, next));
        expect(res.value).toBe(true);
        res = await cb<boolean>((next) => fsw.compareFile(other, file, next, passthrough));
        expect(res.value).toBe(true);
        res = await cb((next) => fsw.compareFile(path.join(tmp, "missing"), file, next));
        expect(res.err).toBeInstanceOf(Error);
    });

    it("reads JSON in every flavour", async () => {
        expect(await fsw.readJsonAsync(file)).toEqual({ a: 1 });
        const empty = path.join(tmp, "empty.json");
        fs.writeFileSync(empty, "");
        expect(await fsw.readJsonAsync(empty)).toBeNull();

        expect((await cb((next) => fsw.readJson(file, next))).value).toEqual({ a: 1 });
        expect((await cb((next) => fsw.readJson(file, next, passthrough))).value).toEqual({ a: 1 });
        fs.writeFileSync(empty, "{bad");
        expect((await cb((next) => fsw.readJson(empty, next))).err).toBeInstanceOf(Error);

        expect(fsw.readJsonSync(file)).toEqual({ a: 1 });
        expect(fsw.readJsonSync(empty)).toBeNull();
        expect(fsw.readJsonSync(path.join(tmp, "missing.json"))).toBeNull();
        expectThrow(() => fsw.readJsonSyncUnsafe(empty));
    });

    it("checks existence", async () => {
        expect((await fsw.isExistsAsync(file)).exists).toBe(true);
        expect((await fsw.isExistsAsync(path.join(tmp, "nope"))).exists).toBe(false);
        const exists = await new Promise<boolean>((resolve) => fsw.isExists(file, (e) => resolve(e)));
        expect(exists).toBe(true);
        expect(await fsw.existsAsync(file)).toBe(true);
    });

    it("creates directory trees", async () => {
        expect(fsw.mkdirSync("")).toBe(false);
        expectThrow(() => fsw.mkdirSync(tmp, "./x"));
        expect(fsw.mkdirSync(tmp, "/one/two/")).toBe(true);
        expect(fsw.mkdirSync(path.join(tmp, "three", "four"))).toBe(true);
        expect(fsw.mkdirSync(path.join(tmp, "one"))).toBe(true);
        expect(fsw.mkdirSync(file)).toBe(false);

        await fsw.mkdirAsyncx(tmp, "/five/six");
        expect(fs.existsSync(path.join(tmp, "five", "six"))).toBe(true);
        await fsw.mkdirAsyncx(path.join(tmp, "seven"));
        expect(fs.existsSync(path.join(tmp, "seven"))).toBe(true);
        await expect(fsw.mkdirAsyncx(tmp, "./bad")).rejects.toBeInstanceOf(Error);

        let reported: any;
        await fsw.mkdirAsync((err) => { reported = err; }, tmp, "./bad");
        expect(reported).toBeInstanceOf(Error);

        expect((await cb((next) => fsw.mkdir(tmp, "/eight", next))).err).toBeFalsy();
        expect((await cb((next) => fsw.mkdir(tmp, "./bad", next, passthrough))).err).toBeInstanceOf(Error);
    });

    it("copies files and directories", async () => {
        const copy = path.join(tmp, "copy.json");
        fsw.copyFileSync(file, copy);
        fsw.copyFileSync(file, copy); // replaces an existing destination
        expect(fs.existsSync(copy)).toBe(true);
        expectThrow(() => fsw.copyFileSync(tmp, copy));
        expectThrow(() => fsw.copyFileSync(file, tmp));
        expectThrow(() => fsw.copyFileSync(path.join(tmp, "missing.json"), copy));

        await fsw.copyFileAsync(file, copy);
        await expect(fsw.copyFileAsync(tmp, copy)).rejects.toBeInstanceOf(Error);
        await expect(fsw.copyFileAsync(file, tmp)).rejects.toBeInstanceOf(Error);
        await expect(fsw.copyFileAsync(path.join(tmp, "missing.json"), copy)).rejects.toBeInstanceOf(Error);
        expect((await cb((next) => fsw.copyFile(file, copy, next))).err).toBeFalsy();

        fsw.mkdirSync(tmp, "/src/sub/");
        fs.writeFileSync(path.join(tmp, "src", "sub", "x.txt"), "x");
        fsw.copyDirSync(path.join(tmp, "src"), path.join(tmp, "dst"));
        expect(fs.existsSync(path.join(tmp, "dst", "sub", "x.txt"))).toBe(true);
        fsw.copyDirSync(path.join(tmp, "missing"), path.join(tmp, "dst2"));
        fsw.copyDirSync(file, path.join(tmp, "dst", "file.json"));
        expect(fs.existsSync(path.join(tmp, "dst", "file.json"))).toBe(true);

        await fsw.copyDirAsync(path.join(tmp, "src"), path.join(tmp, "dst3"));
        expect(fs.existsSync(path.join(tmp, "dst3", "sub", "x.txt"))).toBe(true);
        await expect(fsw.copyDirAsync(path.join(tmp, "missing"), path.join(tmp, "dst4"))).rejects.toBeDefined();
        expect((await cb((next) => fsw.copyDir(path.join(tmp, "src"), path.join(tmp, "dst5"), next))).err).toBeFalsy();
    });

    it("moves files", async () => {
        const dest = path.join(tmp, "moved.json");
        await fsw.moveFileAsync(file, dest);
        expect(fs.existsSync(dest)).toBe(true);
        expect((await cb((next) => fsw.moveFile(dest, file, next))).err).toBeFalsy();
        expect((await cb((next) => fsw.moveFile(path.join(tmp, "missing"), dest, next))).err).toBeInstanceOf(Error);
    });

    it("removes files and directories", async () => {
        fsw.mkdirSync(tmp, "/r1/r2/");
        fs.writeFileSync(path.join(tmp, "r1", "r2", "f.txt"), "f");
        fsw.rmdirSync(path.join(tmp, "r1"));
        expect(fs.existsSync(path.join(tmp, "r1"))).toBe(false);
        fsw.rmdirSync(path.join(tmp, "missing"));

        fsw.mkdirSync(tmp, "/r3/");
        await fsw.rmdirAsync(path.join(tmp, "r3"));
        await fsw.rmdirAsync(file); // a plain file is unlinked
        expect(fs.existsSync(file)).toBe(false);
        await expect(fsw.rmdirAsync(path.join(tmp, "missing"))).rejects.toBeInstanceOf(Error);

        fs.writeFileSync(file, "{}");
        expect((await cb((next) => fsw.rmdir(file, next))).err).toBeFalsy();
        fs.writeFileSync(file, "{}");
        expect((await cb((next) => fsw.unlink(file, next))).err).toBeFalsy();
        expect((await cb((next) => fsw.unlink(file, next))).err).toBeInstanceOf(Error);
    });

    it("walks directories", async () => {
        fsw.mkdirSync(tmp, "/w/deep/");
        fs.writeFileSync(path.join(tmp, "w", "deep", "d.txt"), "d");
        const flat: string[] = [];
        for await (const p of fsw.getFilesAsync(tmp)) flat.push(p);
        const deep: string[] = [];
        for await (const p of fsw.getFilesAsync(tmp, true)) deep.push(p);
        expect(deep.length).toBeGreaterThan(flat.length);
        expect((await fsw.opendirAsync(tmp)).path).toBeDefined();
    });
});
