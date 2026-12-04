"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { formatDay } from "@/lib/dates";
import { errorMessage } from "@/lib/errors";

type Row = FunctionReturnType<typeof api.loans.myRequests>[number];
type Tab = "mine" | "incoming";

const STATUS_STYLE: Record<Row["status"], string> = {
  pending: "bg-amber-50 text-amber-700",
  approved: "bg-green-50 text-green-700",
  declined: "bg-neutral-100 text-neutral-500",
  returned: "bg-neutral-100 text-neutral-600",
  cancelled: "bg-neutral-100 text-neutral-500",
};

export function RequestsView() {
  const [tab, setTab] = useState<Tab>("mine");
  const tabClass = (t: Tab) =>
    `rounded-md px-3 py-1.5 text-sm ${
      tab === t ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100"
    }`;

  return (
    <div>
      <div role="tablist" className="mb-4 flex gap-1">
        <button role="tab" aria-selected={tab === "mine"} className={tabClass("mine")} onClick={() => setTab("mine")}>
          My requests
        </button>
        <button
          role="tab"
          aria-selected={tab === "incoming"}
          className={tabClass("incoming")}
          onClick={() => setTab("incoming")}
        >
          Incoming requests
        </button>
      </div>
      {tab === "mine" ? <MyRequests /> : <IncomingRequests />}
    </div>
  );
}

function MyRequests() {
  const rows = useQuery(api.loans.myRequests);
  return (
    <RequestList rows={rows} empty="You haven’t requested anything yet." partyLabel="Lender">
      {(row) => <MyActions row={row} />}
    </RequestList>
  );
}

function IncomingRequests() {
  const rows = useQuery(api.loans.incomingRequests);
  return (
    <RequestList rows={rows} empty="No requests for your tools yet." partyLabel="Borrower">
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
  empty: string;
  partyLabel: string;
  children: (row: Row) => React.ReactNode;
}) {
  if (rows === undefined) {
    return <div className="h-24 animate-pulse rounded-lg bg-neutral-100" aria-busy="true" />;
  }
  if (rows.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-neutral-300 p-8 text-center text-neutral-500">
        {empty}
      </p>
    );
  }
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row._id} className="rounded-lg border border-neutral-200 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{row.toolName}</p>
              <p className="mt-0.5 text-xs text-neutral-500">
                {partyLabel}: {row.otherPartyName} · {formatDay(row.startDate)} –{" "}
                {formatDay(row.endDate)}
                {row.returnedAt !== null && ` · returned ${formatDay(row.returnedAt)}`}
              </p>
            </div>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs capitalize ${STATUS_STYLE[row.status]}`}>
              {row.status}
            </span>
          </div>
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
  children: React.ReactNode;
}) {
  return (
    <>
      <fieldset disabled={busy} className="mt-3 flex gap-2">
        {children}
      </fieldset>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </>
  );
}

const btn = "rounded-md border px-2.5 py-1 text-xs disabled:opacity-50";

function MyActions({ row }: { row: Row }) {
  const cancel = useMutation(api.loans.cancel);
  const { busy, error, run } = useRowAction();
  if (row.status !== "pending") return null;
  return (
    <Actions busy={busy} error={error}>
      <button
        className={`${btn} border-neutral-300 hover:bg-neutral-50`}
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
          className={`${btn} border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-700`}
          onClick={() => run(() => decide({ loanId: row._id, decision: "approve" }))}
        >
          Approve
        </button>
        <button
          className={`${btn} border-neutral-300 hover:bg-neutral-50`}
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
          className={`${btn} border-neutral-300 hover:bg-neutral-50`}
          onClick={() => run(() => markReturned({ loanId: row._id }))}
        >
          Mark returned
        </button>
      </Actions>
    );
  }
  return null;
}
