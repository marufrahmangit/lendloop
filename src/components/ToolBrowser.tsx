"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { CATEGORY_LABELS, CONDITION_LABELS, type Category } from "@/lib/categories";
import { AvailabilityBadge, EmptyState, ListSkeleton, TrustedBadge } from "@/components/ui";
import { DAY_MS, dayToInput, inputToDay, utcToday } from "@/lib/dates";
import { errorMessage } from "@/lib/errors";

const MAX_LOAN_DAYS = 30;

type Target = { _id: Id<"tools">; name: string };

const noSubscribe = () => () => {};

export function ToolBrowser() {
  // Clock is read on the client only (null during prerender); query is skipped until then.
  const today = useSyncExternalStore(noSubscribe, utcToday, () => null);
  const [category, setCategory] = useState<Category | null>(null);
  const tools = useQuery(
    api.tools.listForBorrowing,
    today === null ? "skip" : { today, ...(category && { category }) },
  );
  const [target, setTarget] = useState<Target | null>(null);
  // Cosmetic only: tools.remove re-checks admin on the server.
  const isAdmin = useQuery(api.users.me)?.role === "admin";

  return (
    <>
      <CategoryChips value={category} onChange={setCategory} />
      {tools === undefined || today === null ? (
        <ListSkeleton rows={4} grid />
      ) : tools.length === 0 ? (
        <EmptyState
          title={
            category ? `No ${CATEGORY_LABELS[category].toLowerCase()} tools yet` : "No tools listed yet"
          }
        >
          <Link href="/app/listings" className="underline hover:text-neutral-900 dark:hover:text-neutral-100">
            List one of yours
          </Link>{" "}
          to get things started.
        </EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {tools.map((tool) => (
            <li key={tool._id} className="flex flex-col rounded-lg border border-neutral-200 dark:border-neutral-800 p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 truncate font-medium">{tool.name}</p>
                <AvailabilityBadge available={tool.available} />
              </div>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                {CATEGORY_LABELS[tool.category]} &middot; {CONDITION_LABELS[tool.condition]} condition
              </p>
              {tool.description && (
                <p className="mt-2 text-sm break-words text-neutral-700 dark:text-neutral-300">{tool.description}</p>
              )}
              <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                  {tool.isMine ? "Your listing" : `Lent by ${tool.ownerFirstName}`}
                  {tool.ownerTrusted && <TrustedBadge />}
                </span>
                {!tool.isMine && (
                  <div className="flex gap-2">
                    {isAdmin && <RemoveButton toolId={tool._id} name={tool.name} />}
                    <button
                      onClick={() => setTarget({ _id: tool._id, name: tool.name })}
                      className="rounded-md bg-neutral-900 dark:bg-neutral-100 dark:text-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700 dark:hover:bg-neutral-300"
                    >
                      Request
                    </button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {target && today !== null && (
        <RequestDialog key={target._id} tool={target} today={today} onClose={() => setTarget(null)} />
      )}
    </>
  );
}

function RemoveButton({ toolId, name }: { toolId: Id<"tools">; name: string }) {
  const remove = useMutation(api.tools.remove);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    if (!window.confirm(`Remove \u201C${name}\u201D? Pending requests will be cancelled.`)) return;
    setError(null);
    setBusy(true);
    try {
      await remove({ toolId });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <>
      <button
        onClick={onClick}
        disabled={busy}
        className="rounded-md border border-red-300 dark:border-red-800 px-3 py-1.5 text-sm text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950 disabled:opacity-50"
      >
        {busy ? "Removing\u2026" : "Remove"}
      </button>
      {error && (
        <p role="alert" className="basis-full text-xs text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </>
  );
}

function CategoryChips({
  value,
  onChange,
}: {
  value: Category | null;
  onChange: (value: Category | null) => void;
}) {
  const options: [Category | null, string][] = [
    [null, "All"],
    ...(Object.entries(CATEGORY_LABELS) as [Category, string][]),
  ];
  return (
    <div role="group" aria-label="Filter by category" className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1">
      {options.map(([key, label]) => {
        const active = value === key;
        return (
          <button
            key={key ?? "all"}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(key)}
            className={`shrink-0 rounded-full border px-3 py-1 text-sm whitespace-nowrap ${
              active
                ? "border-neutral-900 dark:border-neutral-100 bg-neutral-900 dark:bg-neutral-100 dark:text-neutral-900 text-white"
                : "border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800"
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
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
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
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
    "w-full rounded-md border border-neutral-300 dark:border-neutral-600 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none";

  return (
    <dialog
      ref={ref}
      // StrictMode cleanup's close() queues a close event after the dialog is reopened; ignore it.
      onClose={() => {
        if (!ref.current?.open) onClose();
      }}
      className="m-auto w-full max-w-sm rounded-lg p-0 backdrop:bg-black/30"
    >
      <form onSubmit={onSubmit} className="space-y-4 p-5">
        <h2 className="font-medium">Borrow &ldquo;{tool.name}&rdquo;</h2>
        {sent ? (
          <p className="text-sm text-neutral-700 dark:text-neutral-300">
            Request sent. Track it under <Link href="/app/requests" className="underline">My requests</Link>.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="mb-1 block text-neutral-600 dark:text-neutral-300">From</span>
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
              <span className="mb-1 block text-neutral-600 dark:text-neutral-300">To</span>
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
        {!sent && <p className="text-xs text-neutral-500 dark:text-neutral-400">Up to {MAX_LOAN_DAYS} days. Dates are in UTC.</p>}
        {error && (
          <p role="alert" className="rounded-md bg-red-50 dark:bg-red-950 px-3 py-2 text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="rounded-md border border-neutral-300 dark:border-neutral-600 px-3 py-1.5 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800"
          >
            {sent ? "Close" : "Cancel"}
          </button>
          {!sent && (
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-neutral-900 dark:bg-neutral-100 dark:text-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700 dark:hover:bg-neutral-300 disabled:opacity-50"
            >
              {saving ? "Sending\u2026" : "Send request"}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
