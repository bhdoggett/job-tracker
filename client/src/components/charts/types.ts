export interface Series {
  label: string;
  /** One value per label; null = not measured (a gap, never zero). */
  values: (number | null)[];
  tone: "primary" | "secondary" | "tertiary";
}

export interface ChartProps {
  title: string;
  labels: string[];
  series: Series[];
  format?: (n: number) => string;
}

export const W = 560;
export const H = 200;
export const PAD = { top: 12, right: 12, bottom: 24, left: 40 };

export function yScale(series: Series[], extra: number[] = []) {
  const max = Math.max(1, ...extra, ...series.flatMap((s) => s.values.filter((v): v is number => v !== null)));
  const top = max * 1.1;
  const y = (v: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - v / top);
  return { y, ticks: [0, max / 2, max] };
}

export const defaultFormat = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
