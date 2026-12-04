import { createHmac } from "node:crypto";
import { describe, expect, test } from "vitest";
import { sign, timingSafeEqual, verify } from "./hmac";

const SECRET = "test-secret";
const BODY = '{"eventId":"x:requested:1","loanId":"x"}';
const now = () => Math.floor(Date.now() / 1000).toString();

describe("hmac", () => {
  test("sign matches node:crypto (what n8n Code nodes use)", async () => {
    const ts = "1700000000";
    const expected = createHmac("sha256", SECRET).update(`${ts}.${BODY}`).digest("hex");
    expect(await sign(SECRET, ts, BODY)).toBe(expected);
  });

  test("verify accepts a fresh, correct signature (case-insensitive hex)", async () => {
    const ts = now();
    const sig = await sign(SECRET, ts, BODY);
    expect(await verify(SECRET, ts, BODY, sig)).toBe(true);
    expect(await verify(SECRET, ts, BODY, sig.toUpperCase())).toBe(true);
  });

  test("verify rejects a bad signature, tampered body or wrong secret", async () => {
    const ts = now();
    const sig = await sign(SECRET, ts, BODY);
    expect(await verify(SECRET, ts, BODY, "0".repeat(64))).toBe(false);
    expect(await verify(SECRET, ts, BODY + " ", sig)).toBe(false);
    expect(await verify("other-secret", ts, BODY, sig)).toBe(false);
    expect(await verify(SECRET, ts, BODY, sig.slice(0, -1))).toBe(false);
  });

  test("verify rejects stale or future timestamps outside the window", async () => {
    const stale = (Math.floor(Date.now() / 1000) - 301).toString();
    const future = (Math.floor(Date.now() / 1000) + 301).toString();
    expect(await verify(SECRET, stale, BODY, await sign(SECRET, stale, BODY))).toBe(false);
    expect(await verify(SECRET, future, BODY, await sign(SECRET, future, BODY))).toBe(false);
  });

  test("verify rejects missing/malformed inputs without throwing", async () => {
    const ts = now();
    const sig = await sign(SECRET, ts, BODY);
    expect(await verify(SECRET, null, BODY, sig)).toBe(false);
    expect(await verify(SECRET, ts, BODY, null)).toBe(false);
    expect(await verify(SECRET, "12abc", BODY, sig)).toBe(false);
    expect(await verify("", ts, BODY, sig)).toBe(false);
  });

  test("timingSafeEqual", () => {
    expect(timingSafeEqual("abc", "abc")).toBe(true);
    expect(timingSafeEqual("abc", "abd")).toBe(false);
    expect(timingSafeEqual("abc", "abcd")).toBe(false);
  });
});
