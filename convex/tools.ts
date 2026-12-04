import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { fail, getCurrentUser, requireToolOwner, requireToolOwnerOrAdmin, requireUser } from "./lib/auth";
import { isToolAvailable, utcDay } from "./lib/loans";
import { category, condition } from "./schema";

const NAME_MIN = 2;
const NAME_MAX = 60;
const DESCRIPTION_MAX = 300;
const MY_TOOLS_LIMIT = 200;
const BROWSE_LIMIT = 100;

function cleanName(raw: string): string {
  const name = raw.trim();
  if (name.length < NAME_MIN || name.length > NAME_MAX) {
    fail("INVALID", `Name must be ${NAME_MIN}\u2013${NAME_MAX} characters.`);
  }
  return name;
}

function cleanDescription(raw: string): string {
  const description = raw.trim();
  if (description.length > DESCRIPTION_MAX) {
    fail("INVALID", `Description must be at most ${DESCRIPTION_MAX} characters.`);
  }
  return description;
}

const toolDoc = v.object({
  _id: v.id("tools"),
  _creationTime: v.number(),
  ownerId: v.id("users"),
  name: v.string(),
  category,
  condition,
  description: v.string(),
  createdAt: v.number(),
});

/** Public, unauthenticated listing. Deliberately exposes only id, name, category. */
export const listPublic = query({
  args: {},
  returns: v.array(v.object({ _id: v.id("tools"), name: v.string(), category })),
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").order("desc").take(100);
    return tools.map(({ _id, name, category }) => ({ _id, name, category }));
  },
});

/** Display name reduced to a first name: browse cards never show full names or contact info. */
function firstName(name: string | undefined): string {
  return name?.trim().split(/\s+/)[0] || "A neighbor";
}

/**
 * Signed-in browse view: details, availability and the owner's first name only.
 * `category` narrows via the by_category index. `today` is supplied by the client (queries must
 * not read the clock); it only affects display - `loans.request` re-validates on the server clock.
 */
export const listForBorrowing = query({
  args: { today: v.number(), category: v.optional(category) },
  returns: v.array(
    v.object({
      _id: v.id("tools"),
      name: v.string(),
      category,
      condition,
      description: v.string(),
      ownerFirstName: v.string(),
      ownerTrusted: v.boolean(),
      isMine: v.boolean(),
      available: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return []; // signed out, or user row not synced yet
    const today = utcDay(args.today);
    const selected = args.category;
    const tools = await (selected
      ? ctx.db.query("tools").withIndex("by_category", (q) => q.eq("category", selected))
      : ctx.db.query("tools")
    )
      .order("desc")
      .take(BROWSE_LIMIT);
    return await Promise.all(
      tools.map(async (tool) => {
        const [owner, available] = await Promise.all([
          ctx.db.get(tool.ownerId),
          isToolAvailable(ctx, tool._id, today),
        ]);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          ownerFirstName: firstName(owner?.name),
          ownerTrusted: owner?.trustedLender ?? false,
          isMine: tool.ownerId === user._id,
          available,
        };
      }),
    );
  },
});

/** The caller's own listings, newest first. */
export const listMine = query({
  args: {},
  returns: v.array(toolDoc),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .take(MY_TOOLS_LIMIT);
  },
});

/** Owner is always the caller; it is never accepted from the client. */
export const create = mutation({
  args: { name: v.string(), category, condition, description: v.string() },
  returns: v.id("tools"),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await ctx.db.insert("tools", {
      ownerId: user._id,
      name: cleanName(args.name),
      category: args.category,
      condition: args.condition,
      description: cleanDescription(args.description),
      createdAt: Date.now(),
    });
  },
});

/** Owner-only edit. Admins moderate via `remove`, they do not rewrite others' listings. */
export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.optional(v.string()),
    category: v.optional(category),
    condition: v.optional(condition),
    description: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { toolId, ...fields }) => {
    await requireToolOwner(ctx, toolId);
    await ctx.db.patch("tools", toolId, {
      ...(fields.name !== undefined && { name: cleanName(fields.name) }),
      ...(fields.category !== undefined && { category: fields.category }),
      ...(fields.condition !== undefined && { condition: fields.condition }),
      ...(fields.description !== undefined && {
        description: cleanDescription(fields.description),
      }),
    });
    return null;
  },
});

/**
 * Owner or admin. Refuses while the tool is out on an approved loan; pending requests are
 * cancelled in the same transaction so no borrower is left waiting on a deleted tool.
 */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    const { tool } = await requireToolOwnerOrAdmin(ctx, toolId);

    const loans = ctx.db.query("loans").withIndex("by_tool", (q) => q.eq("toolId", toolId));
    const pending = [];
    for await (const loan of loans) {
      if (loan.status === "approved") {
        fail("CONFLICT", "This tool is currently on loan. Mark it returned before removing it.");
      }
      if (loan.status === "pending") pending.push(loan._id);
    }

    const now = Date.now();
    for (const loanId of pending) {
      await ctx.db.patch("loans", loanId, { status: "cancelled", updatedAt: now });
      // Tool row is gone by the time the action runs, so pass its name along.
      await ctx.scheduler.runAfter(0, internal.notify.loanEvent, {
        loanId,
        event: "listing_removed",
        toolNameFallback: tool.name,
      });
    }
    await ctx.db.delete("tools", toolId);
    return null;
  },
});
