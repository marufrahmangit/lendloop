import { relativeTime } from "@/lib/dates";
import type { ReactNode } from "react";

/** Shared presentational pieces so badges, empty and loading states look the same everywhere. */

export type LoanStatus = "pending" | "approved" | "declined" | "returned" | "cancelled";

const TONES = {
  amber: "bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-300 ring-amber-200 dark:ring-amber-800",
  green: "bg-green-50 dark:bg-green-950 text-green-800 dark:text-green-300 ring-green-200 dark:ring-green-800",
  blue: "bg-sky-50 dark:bg-sky-950 text-sky-800 dark:text-sky-300 ring-sky-200 dark:ring-sky-800",
  gray: "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 ring-neutral-200 dark:ring-neutral-700",
} as const;

const STATUS: Record<LoanStatus, { label: string; tone: keyof typeof TONES }> = {
  pending: { label: "Pending", tone: "amber" },
  approved: { label: "Approved", tone: "green" },
  declined: { label: "Declined", tone: "gray" },
  returned: { label: "Returned", tone: "blue" },
  cancelled: { label: "Cancelled", tone: "gray" },
};

export function Badge({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: LoanStatus }) {
  const { label, tone } = STATUS[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function TrustedBadge() {
  return <Badge tone="blue">Trusted Lender</Badge>;
}

export function AvailabilityBadge({ available }: { available: boolean }) {
  return <Badge tone={available ? "green" : "amber"}>{available ? "Available" : "On loan"}</Badge>;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600 px-6 py-10 text-center">
      <p className="font-medium text-neutral-700 dark:text-neutral-300">{title}</p>
      {children && <div className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">{children}</div>}
    </div>
  );
}

/** Placeholder cards matching list/grid layouts while a Convex query loads. */
export function ListSkeleton({ rows = 3, grid = false }: { rows?: number; grid?: boolean }) {
  return (
    <ul aria-busy="true" aria-label="Loading" className={grid ? "grid gap-3 sm:grid-cols-2" : "space-y-3"}>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="animate-pulse rounded-lg border border-neutral-200 dark:border-neutral-800 p-4">
          <div className="h-4 w-1/3 rounded bg-neutral-200 dark:bg-neutral-700" />
          <div className="mt-2 h-3 w-1/2 rounded bg-neutral-100 dark:bg-neutral-800" />
          <div className="mt-4 h-3 w-2/3 rounded bg-neutral-100 dark:bg-neutral-800" />
        </li>
      ))}
    </ul>
  );
}

export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">{subtitle}</p>}
    </div>
  );
}

type ActivityEvent = {
  kind: "request_notified" | "reminder_sent" | "failed";
  event: "requested" | "approved" | "declined" | "cancelled" | "returned" | "listing_removed" | null;
  createdAt: number;
};

const EVENT_LABEL = {
  requested: "Owner notified of request",
  approved: "Borrower notified: approved",
  declined: "Borrower notified: declined",
  cancelled: "Owner notified: cancelled",
  returned: "Borrower notified: returned",
  listing_removed: "Borrower notified: listing removed",
} as const;

function activityLabel(e: ActivityEvent): string {
  if (e.kind === "reminder_sent") return "Overdue reminder sent";
  if (e.kind === "failed") return "Notification failed";
  return e.event ? EVENT_LABEL[e.event] : "Notification sent";
}

/** Muted one-liner, newest first; consecutive duplicate labels collapse to the newest. */
export function ActivityLine({ events }: { events: ActivityEvent[] }) {
  const items: { label: string; createdAt: number }[] = [];
  for (const e of events) {
    const label = activityLabel(e);
    if (items.at(-1)?.label !== label) items.push({ label, createdAt: e.createdAt });
  }
  if (items.length === 0) return null;
  return (
    <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
      {items.map((i) => `${i.label} ${relativeTime(i.createdAt)}`).join(" \u00B7 ")}
    </p>
  );
}
