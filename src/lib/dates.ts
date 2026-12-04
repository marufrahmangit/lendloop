export const DAY_MS = 24 * 60 * 60 * 1000;

/** Loan dates are whole days stored as UTC-midnight ms; these helpers keep the UI in that frame. */
export function utcToday(): number {
  return Math.floor(Date.now() / DAY_MS) * DAY_MS;
}

/** "2026-12-04" (from <input type="date">) -> UTC-midnight ms. */
export function inputToDay(value: string): number {
  return Date.parse(`${value}T00:00:00Z`);
}

/** UTC-midnight ms -> "2026-12-04". */
export function dayToInput(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const RANGE_FORMAT = new Intl.DateTimeFormat(undefined, {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

/** Inclusive day range, e.g. "Dec 4 - 6, 2026 - 3 days". */
export function formatRange(start: number, end: number): string {
  if (end < start) return formatDay(start); // bad data: never show negative days
  const days = Math.round((end - start) / DAY_MS) + 1;
  return `${RANGE_FORMAT.formatRange(start, end)} \u00B7 ${days} ${days === 1 ? "day" : "days"}`;
}

const RELATIVE = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

/** "3 hours ago", "2 days ago", "just now". Past timestamps only; no deps. */
export function relativeTime(ts: number, now: number = Date.now()): string {
  const sec = Math.max(0, Math.round((now - ts) / 1000));
  if (sec < 60) return "just now";
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["minute", 60],
    ["hour", 3600],
    ["day", 86400],
    ["month", 2592000],
    ["year", 31536000],
  ];
  let [unit, size] = units[0];
  for (const u of units) if (sec >= u[1]) [unit, size] = u;
  return RELATIVE.format(-Math.floor(sec / size), unit);
}
