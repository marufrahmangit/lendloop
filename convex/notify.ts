import { v, type Infer } from "convex/values";
import { internalAction, internalQuery, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { EVENT_ID_HEADER, SIGNATURE_HEADER, TIMESTAMP_HEADER, nowSeconds, sign } from "./lib/hmac";
import { loanStatus } from "./schema";
import { automationKey } from "./automation";

export const loanEventKind = v.union(
  v.literal("requested"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
  // Pending request auto-cancelled because the owner/admin removed the listing.
  v.literal("listing_removed"),
);
export type LoanEventKind = Infer<typeof loanEventKind>;

/** Who hears about each event: the party that didn't cause it. */
const RECIPIENT: Record<LoanEventKind, "owner" | "borrower"> = {
  requested: "owner",
  cancelled: "owner",
  approved: "borrower",
  declined: "borrower",
  returned: "borrower",
  listing_removed: "borrower",
};

/** Delay before attempt N+1 after attempt N fails (attempt 1 = initial send). */
const RETRY_DELAYS_MS = [30_000, 2 * 60_000, 10 * 60_000];
const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;
const REQUEST_TIMEOUT_MS = 10_000;

const payloadValidator = v.object({
  eventId: v.string(),
  event: loanEventKind,
  loanId: v.id("loans"),
  toolName: v.string(),
  status: loanStatus,
  startDate: v.string(), // YYYY-MM-DD (UTC)
  endDate: v.string(),
  recipientEmail: v.string(),
  recipientName: v.string(),
});

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Builds the minimal payload n8n needs to send one email - no ids of other users,
 * no descriptions, no counterpart contact details. Null if the loan/recipient is gone.
 */
export const loadPayload = internalQuery({
  args: { loanId: v.id("loans"), event: loanEventKind, toolNameFallback: v.optional(v.string()) },
  returns: v.union(payloadValidator, v.null()),
  handler: async (ctx, { loanId, event, toolNameFallback }) => {
    const loan = await ctx.db.get("loans", loanId);
    if (!loan) return null;
    const recipientId = RECIPIENT[event] === "owner" ? loan.ownerId : loan.borrowerId;
    const [recipient, tool] = await Promise.all([
      ctx.db.get("users", recipientId),
      ctx.db.get("tools", loan.toolId),
    ]);
    if (!recipient) return null;
    return {
      eventId: `${loanId}:${event}:${loan.updatedAt}`,
      event,
      loanId,
      toolName: tool?.name ?? toolNameFallback ?? "a removed listing",
      status: loan.status,
      startDate: isoDay(loan.startDate),
      endDate: isoDay(loan.endDate),
      recipientEmail: recipient.email,
      recipientName: recipient.name,
    };
  },
});

async function recordFailure(ctx: ActionCtx, loanId: Id<"loans">, eventId: string, detail: string) {
  console.error(`[notify] ${eventId} failed: ${detail}`);
  await ctx.runMutation(internal.automation.record, {
    loanId,
    kind: "failed",
    idempotencyKey: automationKey(eventId, "failed"),
    detail: `Notification failed: ${detail}`,
  });
}

/** POST once; returns null on 2xx, otherwise a short reason (never includes secrets). */
async function post(url: string, secret: string, eventId: string, body: string): Promise<string | null> {
  const timestamp = nowSeconds();
  const signature = await sign(secret, timestamp, body);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [TIMESTAMP_HEADER]: timestamp,
        [SIGNATURE_HEADER]: signature,
        [EVENT_ID_HEADER]: eventId,
      },
      body,
      signal: controller.signal,
    });
    return res.ok ? null : `HTTP ${res.status}`;
  } catch (err) {
    return controller.signal.aborted ? "timeout" : `network error: ${(err as Error).name}`;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Scheduled (only if the status change commits) on every loan status change.
 * Signs and POSTs the payload to n8n; retries with backoff via the scheduler.
 * The body is built once on attempt 1 and carried through retries, so the eventId
 * (n8n's idempotency key) and content are identical on every attempt.
 * Timestamp + signature are regenerated per attempt (fresh for the 5-min window).
 * Before each attempt, skips if n8n already wrote back "request_notified" for this
 * eventId (e.g. email sent but the response timed out), so retries never double-send.
 * Never throws: failures end in an automationEvents "failed" row instead.
 */
export const loanEvent = internalAction({
  args: {
    loanId: v.id("loans"),
    event: loanEventKind,
    toolNameFallback: v.optional(v.string()),
    attempt: v.optional(v.number()),
    eventId: v.optional(v.string()),
    body: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const attempt = args.attempt ?? 1;
    let { eventId, body } = args;
    if (eventId === undefined || body === undefined) {
      const payload = await ctx.runQuery(internal.notify.loadPayload, {
        loanId: args.loanId,
        event: args.event,
        toolNameFallback: args.toolNameFallback,
      });
      if (!payload) {
        console.warn(`[notify] ${args.loanId}:${args.event} skipped: loan or recipient missing`);
        return null;
      }
      eventId = payload.eventId;
      body = JSON.stringify(payload);
    }

    const alreadySent = await ctx.runQuery(internal.automation.isRecorded, {
      idempotencyKey: automationKey(eventId, "request_notified"),
    });
    if (alreadySent) {
      console.info(`[notify] ${eventId} already delivered; skipping attempt ${attempt}`);
      return null;
    }

    const url = process.env.N8N_WEBHOOK_URL;
    const secret = process.env.N8N_WEBHOOK_SECRET;
    if (!url || !secret) {
      await recordFailure(ctx, args.loanId, eventId, "N8N_WEBHOOK_URL / N8N_WEBHOOK_SECRET not configured");
      return null;
    }

    const error = await post(url, secret, eventId, body);
    if (error === null) return null;

    if (attempt < MAX_ATTEMPTS) {
      console.warn(`[notify] ${eventId} attempt ${attempt} failed (${error}); retrying`);
      await ctx.scheduler.runAfter(RETRY_DELAYS_MS[attempt - 1], internal.notify.loanEvent, {
        loanId: args.loanId,
        event: args.event,
        attempt: attempt + 1,
        eventId,
        body,
      });
      return null;
    }
    await recordFailure(ctx, args.loanId, eventId, `${error} after ${attempt} attempts`);
    return null;
  },
});
