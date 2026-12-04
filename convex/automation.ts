import { v, type Infer } from "convex/values";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { automationKind } from "./schema";
import { DAY_MS } from "./lib/loans";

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

const OVERDUE_LIMIT = 100;
const OVERDUE_SCAN_LIMIT = 1_000;

const overdueLoan = v.object({
  loanId: v.id("loans"),
  toolName: v.string(),
  borrowerName: v.string(),
  borrowerEmail: v.string(),
  endDate: v.string(), // YYYY-MM-DD (UTC)
  daysOverdue: v.number(),
  reminderKey: v.string(),
});

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Approved (= not yet returned) loans whose inclusive endDate is before `today`,
 * oldest first, minus those already reminded today. `today` (UTC midnight ms) comes
 * from the calling HTTP action so this query stays deterministic.
 * reminderKey = `${loanId}:reminder:${today}` -> at most one reminder per loan per day.
 */
export const listOverdueForReminder = internalQuery({
  args: { today: v.number() },
  returns: v.array(overdueLoan),
  handler: async (ctx, { today }) => {
    const day = isoDay(today);
    const result: Infer<typeof overdueLoan>[] = [];
    let scanned = 0;
    const loans = ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) => q.eq("status", "approved").lt("endDate", today));
    for await (const loan of loans) {
      if (result.length >= OVERDUE_LIMIT || ++scanned > OVERDUE_SCAN_LIMIT) break;
      const reminderKey = `${loan._id}:reminder:${day}`;
      const done = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", automationKey(reminderKey, "reminder_sent")))
        .first();
      if (done) continue;
      const [borrower, tool] = await Promise.all([
        ctx.db.get("users", loan.borrowerId),
        ctx.db.get("tools", loan.toolId),
      ]);
      if (!borrower) continue;
      result.push({
        loanId: loan._id,
        toolName: tool?.name ?? "a borrowed tool",
        borrowerName: borrower.name,
        borrowerEmail: borrower.email,
        endDate: isoDay(loan.endDate),
        daysOverdue: Math.round((today - loan.endDate) / DAY_MS),
        reminderKey,
      });
    }
    return result;
  },
});
