/** Calendar months in the server's local time zone, keyed "YYYY-MM-01". */

const pad = (n: number) => String(n).padStart(2, "0");

export function monthStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function toMonthKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
}

/** Local midnight on the 1st, to local midnight on the next 1st (exclusive). */
export function monthRange(month: string): { start: Date; end: Date } {
  const [y, m] = month.split("-").map(Number);
  return { start: new Date(y, m - 1, 1), end: new Date(y, m, 1) };
}

export function previousMonth(now: Date): string {
  return toMonthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
}

/** Two-month period a month belongs to (Jan–Feb, …, Nov–Dec), named by its first month: "2026-11". */
export function periodOf(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${y}-${pad(m % 2 === 0 ? m - 1 : m)}`;
}
