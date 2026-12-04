import { v } from "convex/values";
import { query } from "./_generated/server";
import { category } from "./schema";

/** Public, unauthenticated listing. Deliberately exposes only id, name, category. */
export const listPublic = query({
  args: {},
  returns: v.array(v.object({ _id: v.id("tools"), name: v.string(), category })),
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").order("desc").take(100);
    return tools.map(({ _id, name, category }) => ({ _id, name, category }));
  },
});
