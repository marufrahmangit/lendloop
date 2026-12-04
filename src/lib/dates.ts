export const DAY_MS = 24 * 60 * 60 * 1000;

/** Loan dates are whole days stored as UTC-midnight ms; these helpers keep the UI in that frame. */
export function utcToday(): number {
  return Math.floor(Date.now() / DAY_MS) * DAY_MS;
}

/** "2026-12-04" (from <input type="date">) → UTC-midnight ms. */
export function inputToDay(value: string): number {
  return Date.parse(`${value}T00:00:00Z`);
}

/** UTC-midnight ms → "2026-12-04". */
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
