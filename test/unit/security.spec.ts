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

// Encryption, payload sanitizing and client-address resolution.
import 'mocha';
import expect from 'expect';
import * as crypto from 'crypto';
import { Encryption, CryptoInfo, md5, ICryptoInfo } from '../../lib/encryption';
import { safeJsonStringify, safeJsonParse, normalizeFormPayload } from '../../lib/form-sanitize';
import {
    parseIp, firstHeader, isLoopback, isTrustedProxy, getPeerIp, getClientIp,
    setTrustProxy, getTrustProxy
} from '../../lib/network-utils';
import { expectThrow } from '../support/assert';

describe("Encryption", () => {
    const inf = Encryption.updateCryptoKeyIV("unit-test-key");

    /** Builds a legacy (AES-128-CBC, base64) ciphertext the way old versions did. */
    function legacyEncrypt(text: string, info: ICryptoInfo): string {
        const cipher = crypto.createCipheriv("aes-128-cbc", info.key, info.iv);
        return Buffer.concat([cipher.update(text, "utf8"), cipher.final()]).toString("base64");
    }

    it("hashes and converts hex", () => {
        expect(md5("abc")).toBe(Encryption.toMd5("abc"));
        expect(Encryption.hexToUtf8(Encryption.utf8ToHex("héllo"))).toBe("héllo");
    });

    it("round-trips v2 (AES-256-GCM) ciphertext", () => {
        const enc = Encryption.encrypt("secret", inf);
        expect(enc.startsWith("v2.")).toBe(true);
        expect(Encryption.encrypt("secret", inf)).not.toBe(enc); // fresh IV each time
        expect(Encryption.decrypt(enc, inf)).toBe("secret");
        expect(Encryption.decrypt(enc, inf, false)).toBe("secret");
    });

    it("detects tampering and truncation", () => {
        const enc = Encryption.encrypt("secret", inf);
        const raw = Buffer.from(enc.slice(3), "base64");
        raw[raw.length - 1] ^= 0xff;
        expect(Encryption.decrypt(`v2.${raw.toString("base64")}`, inf)).toBe("");
        expect(Encryption.decrypt("v2.AAAA", inf)).toBe("");
        expect(Encryption.decrypt(enc, Encryption.updateCryptoKeyIV("other-key"))).toBe("");
    });

    it("derives the AEAD key from oldKey or the legacy key when missing", () => {
        const fromOldKey: ICryptoInfo = { oldKey: "unit-test-key", key: null, iv: null };
        expect(Encryption.decrypt(Encryption.encrypt("a", inf), fromOldKey)).toBe("a");
        expect(fromOldKey.aeadKey).toBeInstanceOf(Buffer); // cached

        const fromKey: ICryptoInfo = { oldKey: "", key: Buffer.alloc(16, 1), iv: Buffer.alloc(16) };
        expect(Encryption.decrypt(Encryption.encrypt("b", fromKey), fromKey)).toBe("b");

        // a frozen info object can not cache the key; it is derived again
        const frozen = Object.freeze({ oldKey: "frozen", key: null, iv: null }) as ICryptoInfo;
        expect(Encryption.decrypt(Encryption.encrypt("c", frozen), frozen)).toBe("c");

        expectThrow(() => Encryption.encrypt("x", { oldKey: "", key: null, iv: null }));
        expect(Encryption.decrypt("v2.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", { oldKey: "", key: null, iv: null })).toBe("");
    });

    it("decrypts the legacy format only when allowed", () => {
        const legacy = legacyEncrypt("old data", inf);
        expect(Encryption.decrypt(legacy, inf)).toBe("old data");
        expect(Encryption.decrypt(legacy, inf, false)).toBe("");
        expect(Encryption.decrypt("not base64 at all!", inf)).toBe("");
        expect(Encryption.decrypt(legacy, { oldKey: "x", key: null, iv: null })).toBe("");
        expect(Encryption.decrypt(legacy, { oldKey: "x", key: Buffer.alloc(8), iv: Buffer.alloc(16) })).toBe("");
    });

    it("rejects non-string and empty input", () => {
        expect(Encryption.decrypt("", inf)).toBe("");
        expect(Encryption.decrypt(undefined as any, inf)).toBe("");
        expect(Encryption.decryptFromHex(undefined as any, inf)).toBe("");
    });

    it("round-trips hex and URI encodings", () => {
        expect(Encryption.decryptFromHex(Encryption.encryptToHex("hex", inf), inf)).toBe("hex");
        expect(Encryption.decryptUri(Encryption.encryptUri("uri", inf), inf)).toBe("uri");
        expect(Encryption.decryptUri("%E0%A4%A", inf)).toBe("");
    });

    it("creates an empty CryptoInfo", () => {
        expect(new CryptoInfo()).toBeInstanceOf(CryptoInfo);
    });
});

describe("form sanitizing", () => {

    it("stringifies safely", () => {
        expect(safeJsonStringify({ a: BigInt(1), b: 2 })).toBe('{"a":"1","b":2}');
        expect(safeJsonStringify(JSON.parse('{"__proto__":{"x":1},"constructor":1,"ok":true}'))).toBe('{"ok":true}');
        const circular: any = {};
        circular.self = circular;
        expect(safeJsonStringify(circular)).toBe("");
        expect(safeJsonStringify(undefined)).toBe("");
    });

    it("parses safely", () => {
        expect(safeJsonParse('{"a":1}')).toEqual({ a: 1 });
        const parsed: any = safeJsonParse('{"__proto__":{"polluted":true},"prototype":1,"b":2}');
        expect(parsed).toEqual({ b: 2 });
        expect(({} as any).polluted).toBeUndefined();
        expect(safeJsonParse("{bad")).toBeUndefined();
    });

    it("normalizes every value type", () => {
        const obj: Record<string, any> = JSON.parse('{"__proto__":1}');
        Object.assign(obj, {
            constructor: "x",
            str: "a\u0001b",
            yes: true,
            nil: null,
            undef: undefined,
            num: 5,
            nan: NaN,
            big: BigInt(10),
            nested: { x: [1, 2] },
            fn: () => 1,
            sym: Symbol("s"),
            noJson: { toJSON: (): undefined => undefined }
        });
        const out = normalizeFormPayload(obj);
        expect(Object.keys(out)).not.toContain("__proto__");
        expect(Object.prototype.hasOwnProperty.call(out, "constructor")).toBe(false);
        expect(out.str).toBe("a\u0001b");
        expect(out.yes).toBe(true);
        expect(out.nil).toBeNull();
        expect(out.num).toBe(5);
        expect(out.nan).toBeNull();
        expect(out.big).toBe("10");
        expect(out.nested).toEqual({ x: [1, 2] });
        expect("fn" in out).toBe(false);
        expect("sym" in out).toBe(false);
        expect("noJson" in out).toBe(false);

        expect(normalizeFormPayload({ s: "a\u0001\tb" }, true).s).toBe("a\tb");
    });

    it("passes non-objects through", () => {
        expect(normalizeFormPayload(null)).toBeNull();
        const arr: any = [1];
        expect(normalizeFormPayload(arr)).toBe(arr);
        expect(normalizeFormPayload("x" as any)).toBe("x");
    });
});

describe("network utils", () => {
    const originalMode = getTrustProxy();
    const req = (remoteAddress: string | undefined, headers: Record<string, any> = {}): any =>
        ({ socket: remoteAddress === null ? undefined : { remoteAddress }, headers });

    afterEach(() => setTrustProxy(originalMode));

    it("parses and canonicalizes IP addresses", () => {
        expect(parseIp(undefined)).toBeUndefined();
        expect(parseIp("   ")).toBeUndefined();
        expect(parseIp(" 203.0.113.7 ")).toBe("203.0.113.7");
        expect(parseIp("203.0.113.7:8080")).toBe("203.0.113.7");
        expect(parseIp("[2001:DB8::1]:443")).toBe("2001:db8::1");
        expect(parseIp("[::1]")).toBe("::1");
        expect(parseIp("[bad")).toBeUndefined();
        expect(parseIp("fe80::1%eth0")).toBe("fe80::1");
        expect(parseIp("::FFFF:192.168.1.1")).toBe("192.168.1.1");
        expect(parseIp("::ffff:c0a8:101")).toBe("192.168.1.1");
        expect(parseIp("::ffff:zz")).toBeUndefined();
        expect(parseIp("2001:0DB8:0000:0000:0000:0000:0000:0001")).toBe("2001:db8::1");
        expect(parseIp("2001:0DB8:0000:0000:0000:0000:0000:0001")).toBe("2001:db8::1"); // cached
        expect(parseIp("localhost")).toBeUndefined();
    });

    it("bounds the IPv6 cache", () => {
        for (let i = 0; i < 1100; i++) {
            expect(parseIp(`2001:db8::${i.toString(16)}`)).toBeDefined();
        }
    });

    it("reads the first valid address of a header", () => {
        expect(firstHeader(undefined)).toBeUndefined();
        expect(firstHeader("")).toBeUndefined();
        expect(firstHeader("203.0.113.7")).toBe("203.0.113.7");
        expect(firstHeader("unknown, 10.0.0.1")).toBe("10.0.0.1");
        expect(firstHeader(["[2001:db8::1]:443", "1.1.1.1"])).toBe("2001:db8::1");
        expect(firstHeader("bad, worse")).toBeUndefined();
    });

    it("classifies loopback, private and public peers", () => {
        setTrustProxy("auto");
        expect(isLoopback(undefined)).toBe(false);
        expect(isLoopback("::1")).toBe(true);
        expect(isLoopback("127.0.0.5")).toBe(true);
        for (const ip of ["10.1.1.1", "192.168.0.1", "169.254.1.1", "172.16.0.1", "172.31.255.1", "fc00::1", "fcab:cd::1", "fd12:3456::1", "fe80::1", "::1"]) {
            expect(isTrustedProxy(ip)).toBe(true);
        }
        for (const ip of ["8.8.8.8", "172.15.0.1", "172.32.0.1", "2001:db8::1", "fec0::1", "fc0::1"]) {
            expect(isTrustedProxy(ip)).toBe(false);
        }
        expect(isTrustedProxy(undefined)).toBe(true);
    });

    it("switches the trust mode", () => {
        setTrustProxy(true);
        expect(getTrustProxy()).toBe("all");
        expect(isTrustedProxy("8.8.8.8")).toBe(true);
        setTrustProxy(false);
        expect(getTrustProxy()).toBe("none");
        expect(isTrustedProxy("127.0.0.1")).toBe(false);
        setTrustProxy("auto");
        expect(getTrustProxy()).toBe("auto");
    });

    it("resolves the client address", () => {
        setTrustProxy("auto");
        expect(getPeerIp(req("::ffff:127.0.0.1"))).toBe("127.0.0.1");
        expect(getPeerIp({ headers: {} } as any)).toBeUndefined();

        // direct public client: headers are ignored
        expect(getClientIp(req("8.8.8.8", { "x-real-ip": "1.2.3.4" }))).toBe("8.8.8.8");
        // trusted proxy: X-Real-IP wins
        expect(getClientIp(req("127.0.0.1", { "x-real-ip": "1.2.3.4" }))).toBe("1.2.3.4");
        // X-Forwarded-For is read right to left, skipping trusted hops
        expect(getClientIp(req("127.0.0.1", { "x-forwarded-for": "6.6.6.6, 5.5.5.5, 10.0.0.2" }))).toBe("5.5.5.5");
        expect(getClientIp(req("127.0.0.1", { "x-forwarded-for": ["6.6.6.6", "10.0.0.2"] }))).toBe("6.6.6.6");
        // every hop trusted: the left-most one is returned
        expect(getClientIp(req("127.0.0.1", { "x-forwarded-for": "10.0.0.3, garbage, 10.0.0.2" }))).toBe("10.0.0.3");
        // nothing usable: fall back to the peer, then to ''
        expect(getClientIp(req("127.0.0.1", { "x-forwarded-for": "garbage" }))).toBe("127.0.0.1");
        expect(getClientIp({ headers: {} } as any)).toBe("");

        setTrustProxy("all");
        expect(getClientIp(req("8.8.8.8", { "x-forwarded-for": "6.6.6.6, 5.5.5.5" }))).toBe("6.6.6.6");
        setTrustProxy("none");
        expect(getClientIp(req("127.0.0.1", { "x-real-ip": "1.2.3.4" }))).toBe("127.0.0.1");
        expect(getClientIp({ headers: {} } as any)).toBe("");
    });
});
