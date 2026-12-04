import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { fail, getCurrentUser } from "./lib/auth";
import { role } from "./schema";

/** Upsert the signed-in user from their verified identity. Role is never client-controlled. */
export const store = mutation({
  args: {},
  returns: v.id("users"),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) fail("UNAUTHENTICATED", "Sign in required.");

    // Requires `email`/`name` claims in the Clerk session token (see README setup).
    const email = identity.email ?? "";
    const name = identity.name?.trim() || email.split("@")[0] || "Anonymous";

    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
      .unique();

    if (existing) {
      if (existing.name !== name || existing.email !== email) {
        await ctx.db.patch(existing._id, { name, email });
      }
      return existing._id;
    }

    return await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      name,
      email,
      role: "user",
      trustedLender: false,
    });
  },
});

export const me = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("users"),
      name: v.string(),
      email: v.string(),
      role,
      trustedLender: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    const { _id, name, email, role, trustedLender } = user;
    return { _id, name, email, role, trustedLender };
  },
});

/** Admin bootstrap (CLI only): npx convex run users:setRole '{"email":"a@b.c","role":"admin"}' */
export const setRole = internalMutation({
  args: { email: v.string(), role },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .unique();
    if (!user) fail("NOT_FOUND", `No user with email ${args.email}. Sign in once first.`);
    await ctx.db.patch(user._id, { role: args.role });
    return null;
  },
});
