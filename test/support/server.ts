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

// Shared state for the integration specs (test/integration/NN-*.spec.ts).
//
// The integration specs drive ONE server instance through its whole life cycle:
// 00-bootstrap creates and starts it, 99-finalize shuts it down. Mocha loads the
// files in name order (`sort: true` in .mocharc.json), so each file may rely on the
// state left by the files before it.
import * as path from 'path';
import * as request from 'superagent';
import expect from 'expect';
import type { IApplication } from '../../lib/server-core';
import type { IAppUtility, ICwServer } from '../../lib/server';
// Registers the test views. Must be imported before the server is initialized.
import './test-view';

/** Repository root (the directory that holds package.json). */
export const repoRoot: string = path.resolve(__dirname, '..', '..');
/** Directory the test project is created in. Removed by 99-finalize. */
export const appRoot: string = path.join(repoRoot, 'dist', 'test');
/** Public directory name of the test project. */
export const projectRoot: string = 'test_web';
/** Directory the server logger writes to. */
export const logDir: string = path.resolve('./log/');

type Agent = ReturnType<typeof request.agent>;

/** Cookie-keeping HTTP client shared by all integration specs (keeps the login session). */
export const agent: Agent = request.agent();

export const state: {
    app: IApplication;
    appUtility: IAppUtility;
    listening: boolean;
    authCookies: string[];
} = {
    app: undefined,
    appUtility: undefined,
    listening: false,
    authCookies: []
};

/** The running server instance. */
export function server(): ICwServer {
    return state.appUtility.server;
}

/** Absolute URL of a path on the test server. */
export function url(p: string): string {
    return `http://localhost:${state.appUtility.port}${p}`;
}

function ready(): void {
    expect(state.listening).toEqual(true);
}

// Every helper resolves for any status code (`ok(() => true)`), so specs assert on
// `res.status` instead of catching superagent errors.
export const http = {
    get: (p: string) => (ready(), agent.get(url(p)).ok(() => true)),
    post: (p: string) => (ready(), agent.post(url(p)).ok(() => true)),
    head: (p: string) => (ready(), agent.head(url(p)).ok(() => true)),
    del: (p: string) => (ready(), agent.delete(url(p)).ok(() => true)),
    put: (p: string) => (ready(), agent.put(url(p)).ok(() => true)),
    /** A client without the shared cookie jar. */
    anonymous: (p: string) => (ready(), request.get(url(p)).ok(() => true))
};

/** Toggles the controller's cached "has default extension" flag to match `config.defaultExt`. */
export function syncDefaultExt(): void {
    const ext = server().config.defaultExt;
    // @ts-ignore private
    state.appUtility.controller._hasDefaultExt = !!(ext && ext.length > 0);
}

/**
 * Temporarily assigns `patch` onto `target`, runs `fn` and restores the previous values,
 * even when `fn` throws.
 */
export async function withPatch<T extends object>(
    target: T, patch: Partial<T>, fn: () => Promise<void> | void
): Promise<void> {
    const old: Record<string, any> = {};
    for (const key of Object.keys(patch)) old[key] = (target as any)[key];
    Object.assign(target, patch);
    try {
        await fn();
    } finally {
        Object.assign(target, old);
    }
}

/** Runs `fn` with the server in production mode (`isDebug = false`). */
export function asProduction(fn: () => Promise<void> | void): Promise<void> {
    return withPatch(server().config, { isDebug: false }, fn);
}

/** Runs `fn` with `useFullOptimization` switched on. */
export function withFullOptimization(fn: () => Promise<void> | void): Promise<void> {
    return withPatch(server().config, { useFullOptimization: true }, fn);
}

export const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/**
 * Calls `send` until `done(res)` is true, at most `attempts` times. Used for cache
 * revalidation checks: file timestamps have a coarse resolution, so the first
 * conditional request right after a cache file is written can still see a change.
 */
export async function retry<T>(
    send: () => Promise<T>, done: (res: T) => boolean, attempts: number = 3, delay: number = 300
): Promise<T> {
    let res: T = await send();
    for (let i = 1; i < attempts && !done(res); i++) {
        await sleep(delay);
        res = await send();
    }
    return res;
}
