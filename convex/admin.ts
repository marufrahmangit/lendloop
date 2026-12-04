import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { mutation, query } from "./_generated/server";
import { fail, requireAdmin } from "./lib/auth";
import { loanStatus, role } from "./schema";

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
