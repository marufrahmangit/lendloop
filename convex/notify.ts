import { v, type Infer } from "convex/values";
import { internalAction } from "./_generated/server";

export const loanEventKind = v.union(
  v.literal("requested"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);
export type LoanEventKind = Infer<typeof loanEventKind>;

/**
 * Fired (via scheduler, only if the status change commits) on every loan status change.
 * TODO step 9: load minimal fields, HMAC-sign, POST to the n8n webhook with retries.
 */
export const loanEvent = internalAction({
  args: { loanId: v.id("loans"), event: loanEventKind },
  returns: v.null(),
  handler: async () => null,
});
