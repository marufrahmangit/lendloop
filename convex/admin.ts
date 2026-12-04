import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { mutation, query } from "./_generated/server";
import { activityEvent, latestActivity } from "./lib/activity";
import { fail, requireAdmin } from "./lib/auth";
import { automationKind, loanStatus, role } from "./schema";

// Every function here starts with requireAdmin: the UI hiding these screens is cosmetic.

const USERS_LIMIT = 200;
/** Per-user listing count is capped so one prolific user can't blow the read budget. */
const LISTING_COUNT_CAP = 100;

const adminLoanRow = v.object({
  _id: v.id("loans"),
  toolName: v.string(),
  ownerName: v.string(),
  borrowerName: v.string(),
  startDate: v.number(),
  endDate: v.number(),
  status: loanStatus,
  createdAt: v.number(),
  returnedAt: v.union(v.number(), v.null()),
  activity: v.array(activityEvent),
});

/** All loans, newest first (by end date when filtered by status). Paginated. */
export const listAllLoans = query({
  args: { paginationOpts: paginationOptsValidator, status: v.optional(loanStatus) },
  returns: paginationResultValidator(adminLoanRow),
  handler: async (ctx, { paginationOpts, status }) => {
    await requireAdmin(ctx);
    const result = await (status
      ? ctx.db.query("loans").withIndex("by_status_endDate", (q) => q.eq("status", status))
      : ctx.db.query("loans")
    )
      .order("desc")
      .paginate(paginationOpts);

    const page = await Promise.all(
      result.page.map(async (loan) => {
        const [tool, owner, borrower] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.ownerId),
          ctx.db.get(loan.borrowerId),
        ]);
        return {
          _id: loan._id,
          toolName: tool?.name ?? "Deleted tool",
          ownerName: owner?.name ?? "Unknown user",
          borrowerName: borrower?.name ?? "Unknown user",
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          createdAt: loan.createdAt,
          returnedAt: loan.returnedAt ?? null,
          activity: await latestActivity(ctx, loan._id, true),
        };
      }),
    );
    return { ...result, page };
  },
});

/** Users with listing counts (capped at LISTING_COUNT_CAP). Emails are admin-only data. */
export const listUsers = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("users"),
      name: v.string(),
      email: v.string(),
      role,
      trustedLender: v.boolean(),
      listingCount: v.number(),
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").order("desc").take(USERS_LIMIT);
    return await Promise.all(
      users.map(async (u) => {
        const tools = await ctx.db
          .query("tools")
          .withIndex("by_owner", (q) => q.eq("ownerId", u._id))
          .take(LISTING_COUNT_CAP);
        return {
          _id: u._id,
          name: u.name,
          email: u.email,
          role: u.role,
          trustedLender: u.trustedLender,
          listingCount: tools.length,
        };
      }),
    );
  },
});

const FAILED_EVENTS_LIMIT = 50;
const RECENT_EVENTS_LIMIT = 100;

/**
 * Automation activity: recent failures first (so they can't scroll out of view behind
 * successes), then recent successes. Each group newest first. No user contact data.
 */
export const listAutomationEvents = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("automationEvents"),
      loanId: v.id("loans"),
      toolName: v.string(),
      kind: automationKind,
      detail: v.union(v.string(), v.null()),
      createdAt: v.number(),
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const failed = await ctx.db
      .query("automationEvents")
      .withIndex("by_kind", (q) => q.eq("kind", "failed"))
      .order("desc")
      .take(FAILED_EVENTS_LIMIT);
    const recent = await ctx.db.query("automationEvents").order("desc").take(RECENT_EVENTS_LIMIT);
    const events = [...failed, ...recent.filter((e) => e.kind !== "failed")];

    return await Promise.all(
      events.map(async (e) => {
        const loan = await ctx.db.get("loans", e.loanId);
        const tool = loan ? await ctx.db.get("tools", loan.toolId) : null;
        return {
          _id: e._id,
          loanId: e.loanId,
          toolName: tool?.name ?? "Deleted tool",
          kind: e.kind,
          detail: e.detail ?? null,
          createdAt: e.createdAt,
        };
      }),
    );
  },
});

/** Idempotent: setting the current value is a no-op. */
export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    const user = await ctx.db.get("users", userId);
    if (!user) fail("NOT_FOUND", "User not found.");
    if (user.trustedLender !== trusted) {
      await ctx.db.patch("users", userId, { trustedLender: trusted });
    }
    return null;
  },
});
