import styles from "./Charts.module.css";
import { ChartFrame } from "./ChartFrame";
import { defaultFormat, PAD, W, yScale, type ChartProps } from "./types";

const GAP = 2;

/** Grouped bars over months. A null value draws no bar. */
export function BarChart(props: ChartProps) {
  const { labels, series, format = defaultFormat } = props;
  const { y } = yScale(series);
  const { ticks } = yScale(series);
  const step = (W - PAD.left - PAD.right) / labels.length;
  const groupWidth = step * 0.7;
  const barWidth = (groupWidth - GAP * (series.length - 1)) / series.length;
  const base = y(0);

  return (
    <ChartFrame {...props} y={y} ticks={ticks}>
      {series.map((s, si) => (
        <g key={s.label} className={styles[s.tone]}>
          {s.values.map((v, i) => v === null ? null : (
            <rect key={i} data-series={s.label} className={styles.bar} rx={2}
              x={PAD.left + step * i + (step - groupWidth) / 2 + si * (barWidth + GAP)}
              y={y(v)} width={barWidth} height={Math.max(0, base - y(v))}>
              <title>{`${s.label}, ${labels[i]}: ${format(v)}`}</title>
            </rect>
          ))}
        </g>
      ))}
    </ChartFrame>
  );
}
