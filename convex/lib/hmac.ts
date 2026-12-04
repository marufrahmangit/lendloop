/**
 * HMAC-SHA256 signing shared by both directions of the Convex <-> n8n link.
 * Signed message = `${timestamp}.${rawBody}`; timestamp = unix seconds (string).
 * Web Crypto only, so it runs in the default Convex runtime (no "use node").
 */

export const TIMESTAMP_HEADER = "X-LendLoop-Timestamp";
export const SIGNATURE_HEADER = "X-LendLoop-Signature";
export const EVENT_ID_HEADER = "X-LendLoop-Event-Id";

/** Max clock skew / replay window accepted by `verify`. */
export const DEFAULT_TOLERANCE_SECONDS = 5 * 60;

const encoder = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sign(secret: string, timestamp: string, rawBody: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${rawBody}`));
  return toHex(mac);
}

/** Compares every byte regardless of where the first mismatch is. */
export function timingSafeEqual(a: string, b: string): boolean {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export function nowSeconds(): string {
  return Math.floor(Date.now() / 1000).toString();
}

/**
 * True only if the timestamp is fresh (within tolerance, either direction) and the
 * signature matches. Never throws on malformed input.
 */
export async function verify(
  secret: string,
  timestamp: string | null,
  rawBody: string,
  signature: string | null,
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
): Promise<boolean> {
  if (!secret || !timestamp || !signature || !/^\d{1,12}$/.test(timestamp)) return false;
  const skew = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (skew > toleranceSeconds) return false;
  const expected = await sign(secret, timestamp, rawBody);
  return timingSafeEqual(expected, signature.trim().toLowerCase());
}
