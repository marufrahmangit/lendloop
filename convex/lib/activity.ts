import { v } from "convex/values";
import type { QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { loanEventKind } from "../notify";
import { automationKind } from "../schema";

const ACTIVITY_LIMIT = 3;

/** kind + event + timestamp only: no detail, idempotency key or error text ever leaves the server here. */
export const activityEvent = v.object({
  kind: automationKind,
  /** Which loan event a request_notified email was about; null for other kinds. */
  event: v.union(loanEventKind, v.null()),
  createdAt: v.number(),
});

const EVENTS = new Set<string>(loanEventKind.members.map((m) => m.value));

/** Key shape (see notify.ts / automation.ts): `${loanId}:${event}:${updatedAt}:${kind}`. */
function parseEvent(kind: string, key: string) {
  if (kind !== "request_notified") return null;
  const event = key.split(":")[1];
  return EVENTS.has(event) ? (event as typeof loanEventKind.type) : null;
}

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
  return events.map((e) => ({
    kind: e.kind,
    event: parseEvent(e.kind, e.idempotencyKey),
    createdAt: e.createdAt,
  }));
}
