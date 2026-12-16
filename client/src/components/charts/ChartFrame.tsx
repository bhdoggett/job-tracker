import type { ReactNode } from "react";
import styles from "./Charts.module.css";
import { defaultFormat, H, PAD, W, type ChartProps } from "./types";

/** Title, legend (2+ series), the plot, axis labels and a table view. */
export function ChartFrame({ title, labels, series, format = defaultFormat, ticks, y, children }: ChartProps & {
  ticks: number[];
  y: (v: number) => number;
  children: ReactNode;
}) {
  const step = (W - PAD.left - PAD.right) / labels.length;
  return (
    <figure className={styles.figure}>
      <figcaption className={styles.title}>{title}</figcaption>
      {series.length >= 2 && (
        <ul className={styles.legend} aria-label="Legend">
          {series.map((s) => (
            <li key={s.label}><span className={`${styles.swatch} ${styles[s.tone]}`} />{s.label}</li>
          ))}
        </ul>
      )}
      <svg className={styles.svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        {ticks.map((t) => (
          <g key={t}>
            <line className={styles.grid} x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text className={styles.axis} x={PAD.left - 6} y={y(t)} textAnchor="end" dominantBaseline="middle">{format(t)}</text>
          </g>
        ))}
        {labels.map((l, i) => (
          <text key={l} className={styles.axis} x={PAD.left + step * (i + 0.5)} y={H - 6} textAnchor="middle">{l}</text>
        ))}
        {children}
      </svg>
      <details className={styles.tableToggle}>
        <summary>Table</summary>
        <table className={styles.table}>
          <thead><tr><th scope="col">Month</th>{series.map((s) => <th key={s.label} scope="col">{s.label}</th>)}</tr></thead>
          <tbody>
            {labels.map((l, i) => (
              <tr key={l}>
                <th scope="row">{l}</th>
                {series.map((s) => <td key={s.label}>{s.values[i] === null ? "—" : format(s.values[i]!)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
