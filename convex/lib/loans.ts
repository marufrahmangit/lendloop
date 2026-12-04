import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { fail } from "./auth";

export const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_LOAN_DAYS = 30;

type Ctx = Pick<QueryCtx, "db">;

/** Midnight UTC of the day containing `ms`. */
export function utcDay(ms: number): number {
  return Math.floor(ms / DAY_MS) * DAY_MS;
}

/** Dates are inclusive UTC-midnight timestamps; `today` comes from the caller's clock. */
export function validateRange(startDate: number, endDate: number, today: number): void {
  const isDay = (d: number) => Number.isSafeInteger(d) && d % DAY_MS === 0;
  if (!isDay(startDate) || !isDay(endDate)) fail("INVALID", "Dates must be whole days.");
  if (startDate < today) fail("INVALID", "Start date can't be in the past.");
  if (endDate < startDate) fail("INVALID", "End date must be on or after the start date.");
  if ((endDate - startDate) / DAY_MS + 1 > MAX_LOAN_DAYS) {
    fail("INVALID", `Loans can be at most ${MAX_LOAN_DAYS} days.`);
  }
}

function overlaps(a: { startDate: number; endDate: number }, b: { startDate: number; endDate: number }) {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

/** First approved (i.e. not yet returned) loan on the tool overlapping the range, if any. */
export async function findApprovedOverlap(
  ctx: Ctx,
  toolId: Id<"tools">,
  range: { startDate: number; endDate: number },
  excludeLoanId?: Id<"loans">,
): Promise<Doc<"loans"> | null> {
  const loans = ctx.db.query("loans").withIndex("by_tool", (q) => q.eq("toolId", toolId));
  for await (const loan of loans) {
    if (loan._id !== excludeLoanId && loan.status === "approved" && overlaps(loan, range)) {
      return loan;
    }
  }
  return null;
}

export async function hasOwnPendingOverlap(
  ctx: Ctx,
  toolId: Id<"tools">,
  borrowerId: Id<"users">,
  range: { startDate: number; endDate: number },
): Promise<boolean> {
  const loans = ctx.db.query("loans").withIndex("by_tool", (q) => q.eq("toolId", toolId));
  for await (const loan of loans) {
    if (loan.borrowerId === borrowerId && loan.status === "pending" && overlaps(loan, range)) {
      return true;
    }
  }
  return false;
}

/**
 * A tool is unavailable while an approved loan has started and not been returned.
 * Overdue loans (end date passed, not returned) count too: the tool is still out.
 */
export async function isToolAvailable(
  ctx: Ctx,
  toolId: Id<"tools">,
  today: number,
): Promise<boolean> {
  const loans = ctx.db.query("loans").withIndex("by_tool", (q) => q.eq("toolId", toolId));
  for await (const loan of loans) {
    if (loan.status === "approved" && loan.startDate <= today) return false;
  }
  return true;
}
