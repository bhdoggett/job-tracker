import styles from "./Charts.module.css";
import { ChartFrame } from "./ChartFrame";
import { defaultFormat, PAD, W, yScale, type ChartProps } from "./types";

/** Lines over months. A null value breaks the line; an optional dashed target line. */
export function LineChart(props: ChartProps & { threshold?: number }) {
  const { labels, series, threshold, format = defaultFormat } = props;
  const { y, ticks } = yScale(series, threshold === undefined ? [] : [threshold]);
  const step = (W - PAD.left - PAD.right) / labels.length;
  const x = (i: number) => PAD.left + step * (i + 0.5);

  return (
    <ChartFrame {...props} y={y} ticks={ticks}>
      {threshold !== undefined && (
        <g>
          <line className={styles.threshold} x1={PAD.left} x2={W - PAD.right} y1={y(threshold)} y2={y(threshold)} />
          <text className={styles.axis} x={W - PAD.right} y={y(threshold) - 4} textAnchor="end">Target {format(threshold)}</text>
        </g>
      )}
      {series.map((s) => {
        const runs: { i: number; v: number }[][] = [];
        s.values.forEach((v, i) => {
          if (v === null) { runs.push([]); return; }
          if (runs.length === 0) runs.push([]);
          runs[runs.length - 1].push({ i, v });
        });
        return (
          <g key={s.label} className={styles[s.tone]}>
            {runs.filter((r) => r.length > 1).map((r) => (
              <path key={r[0].i} data-series={s.label} className={styles.line}
                d={r.map((p, k) => `${k === 0 ? "M" : "L"}${x(p.i)},${y(p.v)}`).join(" ")} />
            ))}
            {s.values.map((v, i) => v === null ? null : (
              <circle key={i} className={styles.dot} cx={x(i)} cy={y(v)} r={4}>
                <title>{`${s.label}, ${labels[i]}: ${format(v)}`}</title>
              </circle>
            ))}
          </g>
        );
      })}
    </ChartFrame>
  );
}
