import { v, type Infer } from "convex/values";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { automationKind } from "./schema";

const MAX_DETAIL = 300;

type AutomationKind = Infer<typeof automationKind>;

/** Kinds n8n is allowed to write back over HTTP ("failed" is Convex-internal only). */
export const writeBackKind = v.union(v.literal("request_notified"), v.literal("reminder_sent"));

/** One row per (event, outcome): retries of the same outcome collapse onto this key. */
export const automationKey = (eventId: string, kind: AutomationKind) => `${eventId}:${kind}`;

async function insertOnce(
  ctx: MutationCtx,
  row: { loanId: Id<"loans">; kind: AutomationKind; idempotencyKey: string; detail?: string },
): Promise<boolean> {
  const existing = await ctx.db
    .query("automationEvents")
    .withIndex("by_key", (q) => q.eq("idempotencyKey", row.idempotencyKey))
    .first();
  if (existing) return false;
  await ctx.db.insert("automationEvents", {
    ...row,
    detail: row.detail?.slice(0, MAX_DETAIL),
    createdAt: Date.now(),
  });
  return true;
}

/**
 * Idempotent: a second call with the same idempotencyKey is a no-op, so retries
 * never create duplicate rows. Returns true if a row was inserted.
 */
export const record = internalMutation({
  args: {
    loanId: v.id("loans"),
    kind: automationKind,
    idempotencyKey: v.string(),
    detail: v.optional(v.string()),
  },
  returns: v.boolean(),
  handler: (ctx, args) => insertOnce(ctx, args),
});

export const isRecorded = internalQuery({
  args: { idempotencyKey: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { idempotencyKey }) => {
    const row = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
      .first();
    return row !== null;
  },
});

/**
 * Commit step for the signed n8n write-back (POST /n8n/automation-event).
 * loanId arrives as an untrusted string, so it is normalized here.
 */
export const recordWriteBack = internalMutation({
  args: { eventId: v.string(), loanId: v.string(), kind: writeBackKind },
  returns: v.union(v.literal("recorded"), v.literal("duplicate"), v.literal("unknown_loan")),
  handler: async (ctx, { eventId, loanId: rawLoanId, kind }) => {
    const loanId = ctx.db.normalizeId("loans", rawLoanId);
    if (!loanId || !(await ctx.db.get("loans", loanId))) return "unknown_loan";
    // eventId = `${loanId}:${event}:...` (see notify.loadPayload)
    const event = eventId.split(":")[1] ?? "update";
    const detail =
      kind === "request_notified" ? `Email sent (${event.replace("_", " ")})` : "Overdue reminder sent";
    const inserted = await insertOnce(ctx, {
      loanId,
      kind,
      idempotencyKey: automationKey(eventId, kind),
      detail,
    });
    return inserted ? "recorded" : "duplicate";
  },
});
