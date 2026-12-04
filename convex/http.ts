import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verify } from "./lib/hmac";
import { utcDay } from "./lib/loans";

const http = httpRouter();

const MAX_BODY_BYTES = 2_048;
const WRITE_BACK_KINDS = ["request_notified", "reminder_sent"] as const;
type WriteBackKind = (typeof WRITE_BACK_KINDS)[number];

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function parseWriteBack(raw: string): { eventId: string; loanId: string; kind: WriteBackKind } | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const { eventId, loanId, kind } = data as Record<string, unknown>;
  if (typeof loanId !== "string" || loanId.length === 0 || loanId.length > 64) return null;
  if (typeof eventId !== "string" || eventId.length > 200 || !eventId.startsWith(`${loanId}:`)) return null;
  if (typeof kind !== "string" || !(WRITE_BACK_KINDS as readonly string[]).includes(kind)) return null;
  return { eventId, loanId, kind: kind as WriteBackKind };
}

/**
 * n8n -> Convex write-back: "this automation step completed for this event".
 * Same HMAC scheme/secret as Convex -> n8n. Idempotent by eventId+kind, so n8n
 * retries are safe: 200 for both new and duplicate rows.
 */
http.route({
  path: "/n8n/automation-event",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const secret = process.env.N8N_WEBHOOK_SECRET;
    if (!secret) {
      console.error("[write-back] N8N_WEBHOOK_SECRET not configured");
      return json(500, { error: "not configured" });
    }
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return json(400, { error: "body too large" });

    const ok = await verify(secret, req.headers.get(TIMESTAMP_HEADER), raw, req.headers.get(SIGNATURE_HEADER));
    if (!ok) return json(401, { error: "invalid signature" });

    const body = parseWriteBack(raw);
    if (!body) return json(400, { error: "invalid body" });

    const result = await ctx.runMutation(internal.automation.recordWriteBack, body);
    if (result === "unknown_loan") return json(400, { error: "unknown loan" });
    return json(200, { status: result });
  }),
});

const OVERDUE_PATH = "/n8n/overdue-loans";

/**
 * n8n daily reminder feed. GET has no body, so the signed message is
 * `${timestamp}.GET /n8n/overdue-loans` (binds the signature to this route).
 * Returns only what the reminder email needs; already-reminded-today loans excluded.
 */
http.route({
  path: OVERDUE_PATH,
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const secret = process.env.N8N_WEBHOOK_SECRET;
    if (!secret) {
      console.error("[overdue] N8N_WEBHOOK_SECRET not configured");
      return json(500, { error: "not configured" });
    }
    const ok = await verify(
      secret,
      req.headers.get(TIMESTAMP_HEADER),
      `GET ${OVERDUE_PATH}`,
      req.headers.get(SIGNATURE_HEADER),
    );
    if (!ok) return json(401, { error: "invalid signature" });

    const loans = await ctx.runQuery(internal.automation.listOverdueForReminder, {
      today: utcDay(Date.now()),
    });
    return json(200, { loans });
  }),
});

export default http;
