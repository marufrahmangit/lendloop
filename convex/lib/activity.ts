import { v } from "convex/values";
import type { QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { automationKind } from "../schema";

const ACTIVITY_LIMIT = 3;

/** kind + timestamp only: no detail, idempotency key or error text ever leaves the server here. */
export const activityEvent = v.object({ kind: automationKind, createdAt: v.number() });

/**
 * Latest automation events for a loan, newest first. "failed" events are
 * operational noise (and may hint at infra problems), so only admins see them.
 */
export async function latestActivity(ctx: QueryCtx, loanId: Id<"loans">, isAdmin: boolean) {
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_loan", (i) => i.eq("loanId", loanId))
    .order("desc")
    .filter((f) => (isAdmin ? true : f.neq(f.field("kind"), "failed")))
    .take(ACTIVITY_LIMIT);
  return events.map((e) => ({ kind: e.kind, createdAt: e.createdAt }));
}
