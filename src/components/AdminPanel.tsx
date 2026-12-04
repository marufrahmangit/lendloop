"use client";

import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { formatRange } from "@/lib/dates";
import { errorMessage } from "@/lib/errors";
import { ActivityLine, EmptyState, ListSkeleton, StatusBadge, TrustedBadge, type LoanStatus } from "@/components/ui";

const STATUSES: LoanStatus[] = ["pending", "approved", "declined", "returned", "cancelled"];
const PAGE_SIZE = 20;
const LISTING_COUNT_CAP = 100; // keep in sync with convex/admin.ts

type Tab = "loans" | "users" | "automation";

export function AdminPanel() {
  const me = useQuery(api.users.me);
  const [tab, setTab] = useState<Tab>("loans");

  if (me === undefined) return <ListSkeleton rows={2} />;
  // Admin queries are only mounted for admins; the server rejects everyone else regardless.
  if (me?.role !== "admin") {
    return (
      <p role="alert" className="rounded-md bg-red-50 dark:bg-red-950 px-3 py-2 text-sm text-red-700 dark:text-red-400">
        Not authorized.
      </p>
    );
  }

  return (
    <>
      <div role="tablist" aria-label="Admin sections" className="mb-5 flex gap-2">
        {(
          [
            ["loans", "All loans"],
            ["users", "Users"],
            ["automation", "Automation"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`rounded-full border px-3 py-1 text-sm ${
              tab === key
                ? "border-neutral-900 dark:border-neutral-100 bg-neutral-900 dark:bg-neutral-100 dark:text-neutral-900 text-white"
                : "border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "loans" ? <AllLoans /> : tab === "users" ? <Users /> : <Automation />}
    </>
  );
}

function AllLoans() {
  const [status, setStatus] = useState<LoanStatus | "">("");
  const { results, status: loadStatus, loadMore } = usePaginatedQuery(
    api.admin.listAllLoans,
    status ? { status } : {},
    { initialNumItems: PAGE_SIZE },
  );

  return (
    <>
      <label className="mb-4 flex items-center gap-2 text-sm">
        <span className="text-neutral-600 dark:text-neutral-300">Status</span>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as LoanStatus | "")}
          className="rounded-md border border-neutral-300 dark:border-neutral-600 px-2 py-1.5 text-sm"
        >
          <option value="">All</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
      </label>
      {loadStatus === "LoadingFirstPage" ? (
        <ListSkeleton />
      ) : results.length === 0 ? (
        <EmptyState title="No loans found" />
      ) : (
        <ul className="space-y-3">
          {results.map((loan) => (
            <li key={loan._id} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{loan.toolName}</p>
                  <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">{formatRange(loan.startDate, loan.endDate)}</p>
                  <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                    Lender: {loan.ownerName} &middot; Borrower: {loan.borrowerName}
                  </p>
                </div>
                <StatusBadge status={loan.status} />
              </div>
              <ActivityLine events={loan.activity} />
            </li>
          ))}
        </ul>
      )}
      {(loadStatus === "CanLoadMore" || loadStatus === "LoadingMore") && (
        <button
          onClick={() => loadMore(PAGE_SIZE)}
          disabled={loadStatus === "LoadingMore"}
          className="mt-4 rounded-md border border-neutral-300 dark:border-neutral-600 px-3 py-1.5 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-50"
        >
          {loadStatus === "LoadingMore" ? "Loading\u2026" : "Load more"}
        </button>
      )}
    </>
  );
}

function Users() {
  const users = useQuery(api.admin.listUsers);
  if (users === undefined) return <ListSkeleton />;
  if (users.length === 0) return <EmptyState title="No users yet" />;
  return (
    <ul className="space-y-3">
      {users.map((u) => (
        <UserRow key={u._id} user={u} />
      ))}
    </ul>
  );
}

function UserRow({
  user,
}: {
  user: {
    _id: Id<"users">;
    name: string;
    email: string;
    role: "admin" | "user";
    trustedLender: boolean;
    listingCount: number;
  };
}) {
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setError(null);
    setBusy(true);
    try {
      await setTrusted({ userId: user._id, trusted: !user.trustedLender });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const count = user.listingCount >= LISTING_COUNT_CAP ? `${LISTING_COUNT_CAP}+` : user.listingCount;
  return (
    <li className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-1.5 font-medium">
            <span className="truncate">{user.name}</span>
            {user.role === "admin" && <span className="text-xs font-normal text-neutral-500 dark:text-neutral-400">(admin)</span>}
            {user.trustedLender && <TrustedBadge />}
          </p>
          <p className="mt-0.5 truncate text-xs text-neutral-500 dark:text-neutral-400">
            {user.email} &middot; {count} {user.listingCount === 1 ? "listing" : "listings"}
          </p>
        </div>
        <button
          onClick={toggle}
          disabled={busy}
          className="rounded-md border border-neutral-300 dark:border-neutral-600 px-3 py-1.5 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-50"
        >
          {user.trustedLender ? "Remove Trusted Lender" : "Mark Trusted Lender"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </li>
  );
}

const KIND_LABEL = {
  failed: "Failed",
  request_notified: "Email sent",
  reminder_sent: "Reminder sent",
} as const;

function Automation() {
  const events = useQuery(api.admin.listAutomationEvents);
  if (events === undefined) return <ListSkeleton />;
  if (events.length === 0) return <EmptyState title="No automation activity yet" />;
  return (
    <ul className="space-y-3">
      {events.map((e) => {
        const failed = e.kind === "failed";
        return (
          <li
            key={e._id}
            className={`rounded-lg border p-4 ${failed ? "border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950" : "border-neutral-200 dark:border-neutral-800"}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{e.toolName}</p>
                {e.detail && (
                  <p className={`mt-1 text-sm ${failed ? "text-red-700 dark:text-red-400" : "text-neutral-700 dark:text-neutral-300"}`}>{e.detail}</p>
                )}
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  <time dateTime={new Date(e.createdAt).toISOString()}>
                    {new Date(e.createdAt).toLocaleString()}
                  </time>
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                  failed ? "bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-300" : "bg-emerald-50 text-emerald-800"
                }`}
              >
                {KIND_LABEL[e.kind]}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
