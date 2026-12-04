import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { activityEvent, latestActivity } from "./lib/activity";
import { fail, getCurrentUser, requireLoanParty, requireUser } from "./lib/auth";
import { findApprovedOverlap, hasOwnPendingOverlap, utcDay, validateRange } from "./lib/loans";
import type { LoanEventKind } from "./notify";
import { loanStatus } from "./schema";

const LIST_LIMIT = 100;
/** Badge cap: the UI shows "99+" beyond this, so reads stay bounded. */
const PENDING_BADGE_LIMIT = 100;

async function notify(ctx: MutationCtx, loanId: Id<"loans">, event: LoanEventKind) {
  await ctx.scheduler.runAfter(0, internal.notify.loanEvent, { loanId, event });
}

/** Borrower and owner always come from the server: caller and tool.ownerId respectively. */
export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.number(), endDate: v.number() },
  returns: v.id("loans"),
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool) fail("NOT_FOUND", "Tool not found.");
    if (tool.ownerId === user._id) fail("FORBIDDEN", "You can't borrow your own tool.");

    const now = Date.now();
    const range = { startDate, endDate };
    validateRange(startDate, endDate, utcDay(now));
    if (await findApprovedOverlap(ctx, toolId, range)) {
      fail("CONFLICT", "The tool is already lent out for some of those dates.");
    }
    if (await hasOwnPendingOverlap(ctx, toolId, user._id, range)) {
      fail("CONFLICT", "You already have a pending request for those dates.");
    }

    const loanId = await ctx.db.insert("loans", {
      toolId,
      borrowerId: user._id,
      ownerId: tool.ownerId,
      startDate,
      endDate,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    });
    await notify(ctx, loanId, "requested");
    return loanId;
  },
});

/** Tool owner approves or declines a pending request. */
export const decide = mutation({
  args: { loanId: v.id("loans"), decision: v.union(v.literal("approve"), v.literal("decline")) },
  returns: v.null(),
  handler: async (ctx, { loanId, decision }) => {
    const { loan } = await requireLoanParty(ctx, loanId, "owner");
    if (loan.status !== "pending") fail("CONFLICT", "This request is no longer pending.");

    const now = Date.now();
    if (decision === "approve") {
      if (loan.endDate < utcDay(now)) fail("CONFLICT", "The requested dates have already passed.");
      if (await findApprovedOverlap(ctx, loan.toolId, loan, loan._id)) {
        fail("CONFLICT", "You've already approved another loan for overlapping dates.");
      }
    }
    const status = decision === "approve" ? "approved" : "declined";
    await ctx.db.patch("loans", loanId, { status, updatedAt: now });
    await notify(ctx, loanId, status);
    return null;
  },
});

/** Borrower withdraws their own pending request. */
export const cancel = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const { loan } = await requireLoanParty(ctx, loanId, "borrower");
    if (loan.status !== "pending") fail("CONFLICT", "Only pending requests can be cancelled.");
    await ctx.db.patch("loans", loanId, { status: "cancelled", updatedAt: Date.now() });
    await notify(ctx, loanId, "cancelled");
    return null;
  },
});

/** Owner confirms the tool came back. */
export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const { loan } = await requireLoanParty(ctx, loanId, "owner");
    if (loan.status !== "approved") fail("CONFLICT", "Only active loans can be marked returned.");
    const now = Date.now();
    await ctx.db.patch("loans", loanId, { status: "returned", returnedAt: now, updatedAt: now });
    await notify(ctx, loanId, "returned");
    return null;
  },
});

/** Request rows expose the other party's display name only - never emails or user ids. */
const requestRow = v.object({
  _id: v.id("loans"),
  toolName: v.string(),
  otherPartyName: v.string(),
  otherPartyTrusted: v.boolean(),
  startDate: v.number(),
  endDate: v.number(),
  status: loanStatus,
  createdAt: v.number(),
  returnedAt: v.union(v.number(), v.null()),
  activity: v.array(activityEvent),
});

async function toRow(ctx: QueryCtx, loan: Doc<"loans">, otherPartyId: Id<"users">) {
  const [tool, other] = await Promise.all([ctx.db.get(loan.toolId), ctx.db.get(otherPartyId)]);
  return {
    _id: loan._id,
    toolName: tool?.name ?? "Deleted tool",
    otherPartyName: other?.name ?? "Unknown user",
    otherPartyTrusted: other?.trustedLender ?? false,
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    createdAt: loan.createdAt,
    returnedAt: loan.returnedAt ?? null,
    activity: await latestActivity(ctx, loan._id, false), // parties never see "failed"
  };
}

/** Requests the caller made as borrower, newest first. */
export const myRequests = query({
  args: {},
  returns: v.array(requestRow),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return []; // signed out, or user row not synced yet
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(loans.map((loan) => toRow(ctx, loan, loan.ownerId)));
  },
});

/** Requests on the caller's tools, newest first. */
export const incomingRequests = query({
  args: {},
  returns: v.array(requestRow),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return []; // signed out, or user row not synced yet
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(loans.map((loan) => toRow(ctx, loan, loan.borrowerId)));
  },
});

/** Pending requests awaiting the caller's decision (nav badge). Bounded; UI caps the display. */
export const incomingPendingCount = query({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return 0;
    const pending = await ctx.db
      .query("loans")
      .withIndex("by_owner_and_status", (q) => q.eq("ownerId", user._id).eq("status", "pending"))
      .take(PENDING_BADGE_LIMIT);
    return pending.length;
  },
});
