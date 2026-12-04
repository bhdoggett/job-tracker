// Date helpers for the Today screen. Dates are "YYYY-MM-DD" strings handled in UTC,
// matching how time entries store their day (UTC midnight of the chosen date).

const DAY_MS = 24 * 60 * 60 * 1000;

function toUtc(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  return fromUtc(toUtc(date) + n * DAY_MS);
}

/** Monday of the ISO week containing `date`. */
export function mondayOf(date: string): string {
  const dow = new Date(toUtc(date)).getUTCDay(); // 0 = Sunday
  return addDays(date, dow === 0 ? -6 : 1 - dow);
}

/** Splits dated tasks into overdue (oldest first), today, and the next 6 days (soonest first). */
export function classifyDue<T extends { dueDate: string | null }>(
  tasks: T[],
  today: string
): { overdue: T[]; today: T[]; thisWeek: T[] } {
  const weekEnd = addDays(today, 6);
  const byDate = (a: T, b: T) => (a.dueDate ?? "").localeCompare(b.dueDate ?? "");
  const dated = tasks.filter((t): t is T & { dueDate: string } => t.dueDate !== null);
  return {
    overdue: dated.filter((t) => t.dueDate < today).sort(byDate),
    today: dated.filter((t) => t.dueDate === today),
    thisWeek: dated.filter((t) => t.dueDate > today && t.dueDate <= weekEnd).sort(byDate),
  };
}

/** Minutes logged per weekday (Mon–Fri) of the week starting `weekStart`. */
export function bucketWeek(
  entries: { startedAt: Date | string | null; durationMin: number | null }[],
  weekStart: string
): { date: string; minutes: number }[] {
  const days = Array.from({ length: 5 }, (_, i) => ({ date: addDays(weekStart, i), minutes: 0 }));
  const index = new Map(days.map((d, i) => [d.date, i]));
  for (const e of entries) {
    if (!e.startedAt) continue;
    const date = (typeof e.startedAt === "string" ? new Date(e.startedAt) : e.startedAt)
      .toISOString()
      .slice(0, 10);
    const i = index.get(date);
    if (i !== undefined) days[i].minutes += e.durationMin ?? 0;
  }
  return days;
}
