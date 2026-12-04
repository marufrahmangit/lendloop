"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/lib/categories";
import { DAY_MS, dayToInput, inputToDay, utcToday } from "@/lib/dates";
import { errorMessage } from "@/lib/errors";

const MAX_LOAN_DAYS = 30;

type Target = { _id: Id<"tools">; name: string };

const noSubscribe = () => () => {};

export function ToolBrowser() {
  // Clock is read on the client only (null during prerender); query is skipped until then.
  const today = useSyncExternalStore(noSubscribe, utcToday, () => null);
  const tools = useQuery(api.tools.listForBorrowing, today === null ? "skip" : { today });
  const [target, setTarget] = useState<Target | null>(null);

  if (tools === undefined || today === null) {
    return <div className="h-24 animate-pulse rounded-lg bg-neutral-100" aria-busy="true" />;
  }
  if (tools.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-neutral-300 p-8 text-center text-neutral-500">
        No tools listed yet.
      </p>
    );
  }

  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2">
        {tools.map((tool) => (
          <li key={tool._id} className="flex flex-col rounded-lg border border-neutral-200 p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 truncate font-medium">{tool.name}</p>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                  tool.available ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"
                }`}
              >
                {tool.available ? "Available" : "On loan"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-neutral-500">
              {CATEGORY_LABELS[tool.category]} · {CONDITION_LABELS[tool.condition]}
            </p>
            {tool.description && (
              <p className="mt-2 text-sm break-words text-neutral-700">{tool.description}</p>
            )}
            <div className="mt-auto pt-3">
              {tool.isMine ? (
                <span className="text-xs text-neutral-400">Your listing</span>
              ) : (
                <button
                  onClick={() => setTarget({ _id: tool._id, name: tool.name })}
                  className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700"
                >
                  Request to borrow
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {target && (
        <RequestDialog key={target._id} tool={target} today={today} onClose={() => setTarget(null)} />
      )}
    </>
  );
}

function RequestDialog({
  tool,
  today,
  onClose,
}: {
  tool: Target;
  today: number;
  onClose: () => void;
}) {
  const request = useMutation(api.loans.request);
  const ref = useRef<HTMLDialogElement>(null);
  const [start, setStart] = useState(dayToInput(today));
  const [end, setEnd] = useState(dayToInput(today));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const maxEnd = start ? dayToInput(inputToDay(start) + (MAX_LOAN_DAYS - 1) * DAY_MS) : undefined;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await request({ toolId: tool._id, startDate: inputToDay(start), endDate: inputToDay(end) });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none";

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto w-full max-w-sm rounded-lg p-0 backdrop:bg-black/30"
    >
      <form onSubmit={onSubmit} className="space-y-4 p-5">
        <h2 className="font-medium">Borrow “{tool.name}”</h2>
        {sent ? (
          <p className="text-sm text-neutral-700">
            Request sent. Track it under <Link href="/app/requests" className="underline">Requests</Link>.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="mb-1 block text-neutral-600">From</span>
              <input
                type="date"
                className={inputClass}
                value={start}
                min={dayToInput(today)}
                onChange={(e) => {
                  setStart(e.target.value);
                  if (end < e.target.value) setEnd(e.target.value);
                }}
                required
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-neutral-600">To</span>
              <input
                type="date"
                className={inputClass}
                value={end}
                min={start}
                max={maxEnd}
                onChange={(e) => setEnd(e.target.value)}
                required
              />
            </label>
          </div>
        )}
        {!sent && <p className="text-xs text-neutral-500">Up to {MAX_LOAN_DAYS} days. Dates are in UTC.</p>}
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50"
          >
            {sent ? "Close" : "Cancel"}
          </button>
          {!sent && (
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700 disabled:opacity-50"
            >
              {saving ? "Sending…" : "Send request"}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
