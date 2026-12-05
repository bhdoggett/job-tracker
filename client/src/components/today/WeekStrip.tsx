import styles from "./WeekStrip.module.css";

interface Props {
  days: { date: string; minutes: number }[];
  today: string;
  selected: string;
  onSelect: (date: string) => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
}

const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });

/** Mon–Sun hours for one week. Past weekdays (and today) with no time are flagged so gaps stand out; weekends never are. */
export function WeekStrip({ days, today, selected, onSelect, onPrevWeek, onNextWeek }: Props) {
  return (
    <div className={styles.strip}>
      <button type="button" className={styles.nav} onClick={onPrevWeek} aria-label="Previous week">
        ‹
      </button>
      {days.map((d) => {
        const date = new Date(`${d.date}T00:00:00Z`);
        const label = `${WEEKDAY.format(date)} ${date.getUTCDate()}`;
        const hours = String(Number((d.minutes / 60).toFixed(2)));
        const dow = date.getUTCDay();
        const weekend = dow === 0 || dow === 6;
        const missing = !weekend && d.minutes === 0 && d.date <= today;
        return (
          <button
            key={d.date}
            type="button"
            className={styles.day}
            data-missing={missing ? "true" : undefined}
            data-weekend={weekend ? "true" : undefined}
            aria-pressed={d.date === selected}
            aria-label={`${label}, ${hours} hours`}
            onClick={() => onSelect(d.date)}
          >
            <span className={styles.dayName}>{label}</span>
            <span className={styles.hours}>{d.minutes === 0 ? "—" : hours}</span>
          </button>
        );
      })}
      <button type="button" className={styles.nav} onClick={onNextWeek} aria-label="Next week">
        ›
      </button>
    </div>
  );
}
