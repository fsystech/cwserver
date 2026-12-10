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

// Assertion helpers shared by every spec.
import expect from 'expect';

/**
 * Runs `next` and returns the error it throws. Logs when nothing was thrown, so the caller's
 * `toBeInstanceOf(Error)` assertion fails with a useful hint.
 */
export function shouldBeError(next: () => void, printerr?: boolean): Error | void {
    try {
        next();
    } catch (e: any) {
        if (printerr === true || process.env.DEBUG_THROW) console.log("THROW:", String(e?.message).split("\n")[0]);
        return e;
    }
    console.log("No Error:", next.toString());
}

/** Runs `next` and rethrows (after logging) anything it throws. */
export function shouldNotError(next: () => void): Error | void {
    try {
        next();
    } catch (e: any) {
        console.log(e);
        console.log("Error at:", next.toString());
        throw e;
    }
}

/** Awaits `next` and returns the error it rejects with, if any. */
export async function shouldBeErrorAsync(next: () => Promise<void>, printerr?: boolean): Promise<Error | void> {
    try {
        await next();
    } catch (e: any) {
        if (printerr === true) console.log(e);
        return e;
    }
}

/** Asserts that `next` throws an Error. */
export function expectThrow(next: () => void): void {
    expect(shouldBeError(next)).toBeInstanceOf(Error);
}

/** Asserts that `next` rejects with an Error. */
export async function expectReject(next: () => Promise<any>): Promise<void> {
    expect(await shouldBeErrorAsync(next)).toBeInstanceOf(Error);
}

/** Asserts that a content-type header contains the given media type. */
export function expectType(value: string | undefined, mediaType: string): void {
    expect(typeof value).toBe("string");
    expect((value as string).toLowerCase()).toContain(mediaType);
}
