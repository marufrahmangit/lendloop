import { relativeTime } from "@/lib/dates";
import type { ReactNode } from "react";

/** Shared presentational pieces so badges, empty and loading states look the same everywhere. */

export type LoanStatus = "pending" | "approved" | "declined" | "returned" | "cancelled";

const TONES = {
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  green: "bg-green-50 text-green-800 ring-green-200",
  blue: "bg-sky-50 text-sky-800 ring-sky-200",
  gray: "bg-neutral-100 text-neutral-600 ring-neutral-200",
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
    <div className="rounded-lg border border-dashed border-neutral-300 px-6 py-10 text-center">
      <p className="font-medium text-neutral-700">{title}</p>
      {children && <div className="mt-1 text-sm text-neutral-500">{children}</div>}
    </div>
  );
}

/** Placeholder cards matching list/grid layouts while a Convex query loads. */
export function ListSkeleton({ rows = 3, grid = false }: { rows?: number; grid?: boolean }) {
  return (
    <ul aria-busy="true" aria-label="Loading" className={grid ? "grid gap-3 sm:grid-cols-2" : "space-y-3"}>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="animate-pulse rounded-lg border border-neutral-200 p-4">
          <div className="h-4 w-1/3 rounded bg-neutral-200" />
          <div className="mt-2 h-3 w-1/2 rounded bg-neutral-100" />
          <div className="mt-4 h-3 w-2/3 rounded bg-neutral-100" />
        </li>
      ))}
    </ul>
  );
}

export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-neutral-500">{subtitle}</p>}
    </div>
  );
}

const ACTIVITY_LABEL = {
  request_notified: "Owner notified",
  reminder_sent: "Reminder sent",
  failed: "Automation failed",
} as const;

/** Muted one-liner, e.g. "Reminder sent 2 days ago - Owner notified 3 hours ago". */
export function ActivityLine({ events }: { events: { kind: keyof typeof ACTIVITY_LABEL; createdAt: number }[] }) {
  if (events.length === 0) return null;
  return (
    <p className="mt-2 text-xs text-neutral-400">
      {events.map((e) => `${ACTIVITY_LABEL[e.kind]} ${relativeTime(e.createdAt)}`).join(" \u00B7 ")}
    </p>
  );
}
