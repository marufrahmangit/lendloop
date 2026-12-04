"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { formatDay, formatRange } from "@/lib/dates";
import { ActivityLine, EmptyState, ListSkeleton, StatusBadge, TrustedBadge } from "@/components/ui";
import { errorMessage } from "@/lib/errors";

type Row = FunctionReturnType<typeof api.loans.myRequests>[number];

export function MyRequests() {
  const rows = useQuery(api.loans.myRequests);
  return (
    <RequestList
      rows={rows}
      partyLabel="Lender"
      empty={
        <EmptyState title="No requests yet">
          <Link href="/app" className="underline hover:text-neutral-900 dark:hover:text-neutral-100">
            Browse tools
          </Link>{" "}
          to borrow something.
        </EmptyState>
      }
    >
      {(row) => <MyActions row={row} />}
    </RequestList>
  );
}

export function IncomingRequests() {
  const rows = useQuery(api.loans.incomingRequests);
  return (
    <RequestList
      rows={rows}
      partyLabel="Borrower"
      empty={
        <EmptyState title="No incoming requests">
          Requests for your{" "}
          <Link href="/app/listings" className="underline hover:text-neutral-900 dark:hover:text-neutral-100">
            listings
          </Link>{" "}
          will show up here.
        </EmptyState>
      }
    >
      {(row) => <IncomingActions row={row} />}
    </RequestList>
  );
}

function RequestList({
  rows,
  empty,
  partyLabel,
  children,
}: {
  rows: Row[] | undefined;
  empty: ReactNode;
  partyLabel: string;
  children: (row: Row) => ReactNode;
}) {
  if (rows === undefined) return <ListSkeleton />;
  if (rows.length === 0) return empty;
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row._id} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{row.toolName}</p>
              <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">{formatRange(row.startDate, row.endDate)}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                <span>
                  {partyLabel}: {row.otherPartyName}
                </span>
                {partyLabel === "Lender" && row.otherPartyTrusted && <TrustedBadge />}
                {row.returnedAt !== null && <span>&middot; returned {formatDay(row.returnedAt)}</span>}
              </p>
            </div>
            <StatusBadge status={row.status} />
          </div>
          <ActivityLine events={row.activity} />
          {children(row)}
        </li>
      ))}
    </ul>
  );
}

/** Runs one action at a time per row and shows its error inline. */
function useRowAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

function Actions({
  busy,
  error,
  children,
}: {
  busy: boolean;
  error: string | null;
  children: ReactNode;
}) {
  return (
    <>
      <fieldset disabled={busy} className="mt-3 flex flex-wrap gap-2">
        {children}
      </fieldset>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </>
  );
}

const btn = "rounded-md border px-3 py-1.5 text-sm disabled:opacity-50";

function MyActions({ row }: { row: Row }) {
  const cancel = useMutation(api.loans.cancel);
  const { busy, error, run } = useRowAction();
  if (row.status !== "pending") return null;
  return (
    <Actions busy={busy} error={error}>
      <button
        className={`${btn} border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-800`}
        onClick={() => run(() => cancel({ loanId: row._id }))}
      >
        Cancel request
      </button>
    </Actions>
  );
}

function IncomingActions({ row }: { row: Row }) {
  const decide = useMutation(api.loans.decide);
  const markReturned = useMutation(api.loans.markReturned);
  const { busy, error, run } = useRowAction();

  if (row.status === "pending") {
    return (
      <Actions busy={busy} error={error}>
        <button
          className={`${btn} border-neutral-900 dark:border-neutral-100 bg-neutral-900 dark:bg-neutral-100 dark:text-neutral-900 text-white hover:bg-neutral-700 dark:hover:bg-neutral-300`}
          onClick={() => run(() => decide({ loanId: row._id, decision: "approve" }))}
        >
          Approve
        </button>
        <button
          className={`${btn} border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-800`}
          onClick={() => run(() => decide({ loanId: row._id, decision: "decline" }))}
        >
          Decline
        </button>
      </Actions>
    );
  }
  if (row.status === "approved") {
    return (
      <Actions busy={busy} error={error}>
        <button
          className={`${btn} border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-800`}
          onClick={() => run(() => markReturned({ loanId: row._id }))}
        >
          Mark returned
        </button>
      </Actions>
    );
  }
  return null;
}
