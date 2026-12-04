import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { automationKind } from "./schema";

const MAX_DETAIL = 300;

/**
 * Idempotent: a second call with the same idempotencyKey is a no-op, so retries
 * (Convex scheduler or n8n write-backs) never create duplicate rows.
 * Returns true if a row was inserted.
 */
export const record = internalMutation({
  args: {
    loanId: v.id("loans"),
    kind: automationKind,
    idempotencyKey: v.string(),
    detail: v.optional(v.string()),
  },
  returns: v.boolean(),
  handler: async (ctx, { loanId, kind, idempotencyKey, detail }) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
      .first();
    if (existing) return false;
    await ctx.db.insert("automationEvents", {
      loanId,
      kind,
      idempotencyKey,
      detail: detail?.slice(0, MAX_DETAIL),
      createdAt: Date.now(),
    });
    return true;
  },
});
