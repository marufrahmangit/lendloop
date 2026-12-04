import { ConvexError } from "convex/values";
import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

export type ErrorCode = "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "INVALID" | "CONFLICT";

export function fail(code: ErrorCode, message: string): never {
  throw new ConvexError({ code, message });
}

// MutationCtx/ActionCtx-with-db are supersets of QueryCtx's db reader, so these work in both.
type Ctx = Pick<QueryCtx, "auth" | "db">;

export async function getCurrentUser(ctx: Ctx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

export async function requireUser(ctx: Ctx): Promise<Doc<"users">> {
  const user = await getCurrentUser(ctx);
  if (!user) fail("UNAUTHENTICATED", "Sign in required.");
  return user;
}

export async function requireAdmin(ctx: Ctx): Promise<Doc<"users">> {
  const user = await requireUser(ctx);
  if (user.role !== "admin") fail("FORBIDDEN", "Admin only.");
  return user;
}

export async function requireToolOwner(
  ctx: Ctx,
  toolId: Id<"tools">,
): Promise<{ user: Doc<"users">; tool: Doc<"tools"> }> {
  const user = await requireUser(ctx);
  const tool = await ctx.db.get(toolId);
  if (!tool) fail("NOT_FOUND", "Tool not found.");
  if (tool.ownerId !== user._id) fail("FORBIDDEN", "You do not own this tool.");
  return { user, tool };
}

/** Owner may act; admin may act on any tool (used for moderation actions like removal). */
export async function requireToolOwnerOrAdmin(
  ctx: Ctx,
  toolId: Id<"tools">,
): Promise<{ user: Doc<"users">; tool: Doc<"tools"> }> {
  const user = await requireUser(ctx);
  const tool = await ctx.db.get(toolId);
  if (!tool) fail("NOT_FOUND", "Tool not found.");
  if (tool.ownerId !== user._id && user.role !== "admin") {
    fail("FORBIDDEN", "You can only remove your own tools.");
  }
  return { user, tool };
}

export type LoanParty = "owner" | "borrower" | "either";

export async function requireLoanParty(
  ctx: Ctx,
  loanId: Id<"loans">,
  party: LoanParty,
): Promise<{ user: Doc<"users">; loan: Doc<"loans"> }> {
  const user = await requireUser(ctx);
  const loan = await ctx.db.get(loanId);
  if (!loan) fail("NOT_FOUND", "Loan not found.");
  const isOwner = loan.ownerId === user._id;
  const isBorrower = loan.borrowerId === user._id;
  const allowed =
    party === "owner" ? isOwner : party === "borrower" ? isBorrower : isOwner || isBorrower;
  if (!allowed) fail("FORBIDDEN", "Not a party to this loan.");
  return { user, loan };
}
