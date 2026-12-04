/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { automationKey } from "./automation";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, nowSeconds, sign } from "./lib/hmac";
import { DAY_MS, utcDay } from "./lib/loans";

const modules = import.meta.glob("./**/*.ts");
const SECRET = "test-webhook-secret";

function setup() {
  const t = convexTest(schema, modules);
  const addUser = async (name: string, role: "admin" | "user" = "user") => {
    const tokenIdentifier = `test|${name}`;
    const id = await t.run((ctx) =>
      ctx.db.insert("users", { tokenIdentifier, name, email: `${name}@example.test`, role, trustedLender: false }),
    );
    return { id, as: t.withIdentity({ tokenIdentifier, subject: name, issuer: "test" }) };
  };
  return { t, addUser };
}

/** Asserts the promise rejects with a ConvexError carrying `code`. */
async function expectCode(promise: Promise<unknown>, code: string) {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(ConvexError);
  expect((err as ConvexError<{ code: string }>).data.code).toBe(code);
}

const newTool = { name: "Cordless drill", category: "power_tools", condition: "good", description: "18V" } as const;

beforeEach(() => {
  vi.useFakeTimers(); // keeps scheduled notify.loanEvent from running mid-test
  process.env.N8N_WEBHOOK_SECRET = SECRET;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("authorization", () => {
  test("non-owner cannot update a listing", async () => {
    const { addUser } = setup();
    const alice = await addUser("alice");
    const bob = await addUser("bob");
    const toolId = await alice.as.mutation(api.tools.create, newTool);
    await expectCode(bob.as.mutation(api.tools.update, { toolId, name: "Mine now" }), "FORBIDDEN");
  });

  test("non-admin cannot call admin queries", async () => {
    const { addUser } = setup();
    const bob = await addUser("bob");
    await expectCode(bob.as.query(api.admin.listUsers, {}), "FORBIDDEN");
    await expectCode(bob.as.query(api.admin.listAutomationEvents, {}), "FORBIDDEN");
  });

  test("admin can call admin queries", async () => {
    const { addUser } = setup();
    const admin = await addUser("root", "admin");
    await expect(admin.as.query(api.admin.listAutomationEvents, {})).resolves.toEqual([]);
  });
});

describe("borrow requests", () => {
  test("cannot request your own tool", async () => {
    const { addUser } = setup();
    const alice = await addUser("alice");
    const toolId = await alice.as.mutation(api.tools.create, newTool);
    const start = utcDay(Date.now()) + DAY_MS;
    await expectCode(
      alice.as.mutation(api.loans.request, { toolId, startDate: start, endDate: start + DAY_MS }),
      "FORBIDDEN",
    );
  });

  test("request overlapping an approved loan is rejected", async () => {
    const { addUser } = setup();
    const alice = await addUser("alice");
    const bob = await addUser("bob");
    const carol = await addUser("carol");
    const toolId = await alice.as.mutation(api.tools.create, newTool);
    const day1 = utcDay(Date.now()) + DAY_MS;

    const loanId = await bob.as.mutation(api.loans.request, { toolId, startDate: day1, endDate: day1 + 2 * DAY_MS });
    await alice.as.mutation(api.loans.decide, { loanId, decision: "approve" });

    await expectCode(
      carol.as.mutation(api.loans.request, { toolId, startDate: day1 + 2 * DAY_MS, endDate: day1 + 4 * DAY_MS }),
      "CONFLICT",
    );
    // Adjacent (non-overlapping) range is fine.
    await expect(
      carol.as.mutation(api.loans.request, { toolId, startDate: day1 + 3 * DAY_MS, endDate: day1 + 4 * DAY_MS }),
    ).resolves.toBeDefined();
  });
});

async function signedFetch(t: ReturnType<typeof setup>["t"], path: string, init: { method: "GET" | "POST"; body?: string }) {
  const ts = nowSeconds();
  const message = init.body ?? `${init.method} ${path}`;
  return await t.fetch(path, {
    method: init.method,
    body: init.body,
    headers: { [TIMESTAMP_HEADER]: ts, [SIGNATURE_HEADER]: await sign(SECRET, ts, message) },
  });
}

async function seedLoan(t: ReturnType<typeof setup>["t"], owner: Id<"users">, borrower: Id<"users">, endDate: number) {
  return await t.run(async (ctx) => {
    const toolId = await ctx.db.insert("tools", { ownerId: owner, ...newTool, createdAt: 0 });
    return await ctx.db.insert("loans", {
      toolId,
      borrowerId: borrower,
      ownerId: owner,
      startDate: endDate - 2 * DAY_MS,
      endDate,
      status: "approved",
      createdAt: 0,
      updatedAt: 0,
    });
  });
}

describe("n8n write-back", () => {
  test("duplicate write-back does not create a second record", async () => {
    const { t, addUser } = setup();
    const alice = await addUser("alice");
    const bob = await addUser("bob");
    const loanId = await seedLoan(t, alice.id, bob.id, utcDay(Date.now()) + DAY_MS);
    const body = JSON.stringify({ eventId: `${loanId}:approved:123`, loanId, kind: "request_notified" });

    const first = await signedFetch(t, "/n8n/automation-event", { method: "POST", body });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ status: "recorded" });

    const second = await signedFetch(t, "/n8n/automation-event", { method: "POST", body });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ status: "duplicate" });

    const rows = await t.run((ctx) =>
      ctx.db.query("automationEvents").withIndex("by_loan", (q) => q.eq("loanId", loanId)).collect(),
    );
    expect(rows).toHaveLength(1);
  });

  test("write-back with a bad signature is rejected and records nothing", async () => {
    const { t, addUser } = setup();
    const alice = await addUser("alice");
    const bob = await addUser("bob");
    const loanId = await seedLoan(t, alice.id, bob.id, utcDay(Date.now()) + DAY_MS);
    const body = JSON.stringify({ eventId: `${loanId}:approved:1`, loanId, kind: "request_notified" });
    const res = await t.fetch("/n8n/automation-event", {
      method: "POST",
      body,
      headers: { [TIMESTAMP_HEADER]: nowSeconds(), [SIGNATURE_HEADER]: "0".repeat(64) },
    });
    expect(res.status).toBe(401);
    expect(await t.run((ctx) => ctx.db.query("automationEvents").collect())).toHaveLength(0);
  });
});

describe("overdue feed", () => {
  test("excludes loans already reminded today, includes them again tomorrow", async () => {
    const { t, addUser } = setup();
    const alice = await addUser("alice");
    const bob = await addUser("bob");
    const today = utcDay(Date.now());
    const overdue = await seedLoan(t, alice.id, bob.id, today - 2 * DAY_MS);
    await seedLoan(t, alice.id, bob.id, today + DAY_MS); // not overdue

    const before = await t.query(internal.automation.listOverdueForReminder, { today });
    expect(before.map((l) => l.loanId)).toEqual([overdue]);
    expect(before[0]).toMatchObject({ daysOverdue: 2, borrowerEmail: "bob@example.test" });

    const { reminderKey } = before[0];
    await t.mutation(internal.automation.recordWriteBack, {
      eventId: reminderKey,
      loanId: overdue,
      kind: "reminder_sent",
    });
    expect(
      await t.run((ctx) =>
        ctx.db
          .query("automationEvents")
          .withIndex("by_key", (q) => q.eq("idempotencyKey", automationKey(reminderKey, "reminder_sent")))
          .collect(),
      ),
    ).toHaveLength(1);

    expect(await t.query(internal.automation.listOverdueForReminder, { today })).toEqual([]);
    const tomorrow = await t.query(internal.automation.listOverdueForReminder, { today: today + DAY_MS });
    expect(tomorrow.map((l) => l.loanId)).toEqual([overdue]);
  });

  test("signed GET returns the feed; unsigned GET is rejected", async () => {
    const { t, addUser } = setup();
    const alice = await addUser("alice");
    const bob = await addUser("bob");
    await seedLoan(t, alice.id, bob.id, utcDay(Date.now()) - DAY_MS);

    const ok = await signedFetch(t, "/n8n/overdue-loans", { method: "GET" });
    expect(ok.status).toBe(200);
    const unsigned = await t.fetch("/n8n/overdue-loans", { method: "GET" });
    expect(unsigned.status).toBe(401);
  });
});

describe("loan activity", () => {
  test("parties never receive failed events; admins do", async () => {
    const { t, addUser } = setup();
    const alice = await addUser("alice");
    const bob = await addUser("bob");
    const admin = await addUser("root", "admin");
    const loanId = await seedLoan(t, alice.id, bob.id, utcDay(Date.now()) + DAY_MS);
    await t.run(async (ctx) => {
      const base = { loanId, detail: "secret internal error text" };
      await ctx.db.insert("automationEvents", { ...base, kind: "request_notified", idempotencyKey: `${loanId}:approved:1:request_notified`, createdAt: 1 });
      await ctx.db.insert("automationEvents", { ...base, kind: "failed", idempotencyKey: `${loanId}:approved:1:failed`, createdAt: 2 });
    });
    const mine = await bob.as.query(api.loans.myRequests, {});
    const incoming = await alice.as.query(api.loans.incomingRequests, {});
    for (const rows of [mine, incoming]) {
      expect(rows[0].activity).toEqual([{ kind: "request_notified", event: "approved", createdAt: 1 }]);
    }
    const all = await admin.as.query(api.admin.listAllLoans, { paginationOpts: { numItems: 10, cursor: null } });
    expect(all.page[0].activity.map((e) => e.kind).sort()).toEqual(["failed", "request_notified"]);
  });
});
