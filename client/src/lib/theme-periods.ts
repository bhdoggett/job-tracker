import type { MonthlyReport, ThemeKey } from "@job-tracker/shared";

export interface PeriodThemes {
  /** First month of the two-month period, e.g. "2026-11". */
  period: string;
  counts: Partial<Record<ThemeKey, number>>;
  /** Some month in the period is missing, or seed and generated data were mixed. */
  partial: boolean;
}

export function periodOf(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${y}-${String(m % 2 === 0 ? m - 1 : m).padStart(2, "0")}`;
}

/**
 * Theme counts per two-month period. The seed period row counts while no month of the period has
 * generated themes; after that only generated months count, so no comment is counted twice.
 */
export function periodThemes(reports: MonthlyReport[]): PeriodThemes[] {
  const byPeriod = new Map<string, MonthlyReport[]>();
  for (const r of [...reports].sort((a, b) => a.month.localeCompare(b.month))) {
    const key = periodOf(r.month);
    byPeriod.set(key, [...(byPeriod.get(key) ?? []), r]);
  }
  return [...byPeriod].map(([period, rows]) => {
    const generated = rows.filter((r) => r.source === "generated");
    if (generated.length === 0) {
      const seed = rows.find((r) => r.themes?.basis === "period");
      return { period, counts: seed?.themes?.counts ?? {}, partial: !seed };
    }
    const counts: Partial<Record<ThemeKey, number>> = {};
    for (const r of generated) {
      for (const [k, v] of Object.entries(r.themes?.counts ?? {}) as [ThemeKey, number][]) counts[k] = (counts[k] ?? 0) + v;
    }
    const partial = generated.length < 2 || generated.some((r) => !r.themes);
    return { period, counts, partial };
  });
}
