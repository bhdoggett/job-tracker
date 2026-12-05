import { useId, useState } from "react";
import type { TaskWithProject, TodayResponse } from "@job-tracker/shared";
import { TaskAttribution } from "../TaskAttribution";
import styles from "./DueTasks.module.css";

interface Props {
  due: TodayResponse["due"];
  undated: TaskWithProject[];
  today: string;
  onOpen: (task: TaskWithProject) => void;
}

const SHORT = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

function dueLabel(dueDate: string, today: string): string {
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000);
  if (days === 0) return "Today";
  if (days > 0) return `${days} ${days === 1 ? "day" : "days"} late`;
  return SHORT.format(new Date(`${dueDate}T00:00:00Z`));
}

function TaskRow({ task, today, tone, onOpen }: { task: TaskWithProject; today: string; tone?: string; onOpen: Props["onOpen"] }) {
  return (
    <li>
      <button type="button" className={styles.row} onClick={() => onOpen(task)}>
        <span className={styles.title}>
          {task.title}
          <TaskAttribution task={task} compact />
        </span>
        <span className={styles.meta}>
          <span className={styles.pill}>{task.projectName ?? "Business"}</span>
          {task.dueDate && <span className={tone}>{dueLabel(task.dueDate, today)}</span>}
        </span>
      </button>
    </li>
  );
}

/** Tasks with due dates (overdue, today, next 6 days), then an expandable list of undated open tasks. */
export function DueTasks({ due, undated, today, onOpen }: Props) {
  const [showUndated, setShowUndated] = useState(false);
  const undatedId = useId();
  const groups = [
    { key: "overdue", title: "Overdue", tasks: due.overdue, tone: styles.overdue },
    { key: "today", title: "Today", tasks: due.today, tone: styles.today },
    { key: "week", title: "This week", tasks: due.thisWeek, tone: styles.muted },
  ].filter((g) => g.tasks.length > 0);

  return (
    <div className={styles.wrap}>
      {groups.length === 0 && <p className={styles.empty}>Nothing due this week.</p>}
      {groups.map((g) => (
        <section key={g.key} className={styles.group}>
          <h3 className={styles.groupTitle}>{g.title}</h3>
          <ul className={styles.list}>
            {g.tasks.map((t) => (
              <TaskRow key={t.id} task={t} today={today} tone={g.tone} onOpen={onOpen} />
            ))}
          </ul>
        </section>
      ))}

      {undated.length > 0 && (
        <section className={styles.group}>
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={showUndated}
            aria-controls={undatedId}
            onClick={() => setShowUndated((v) => !v)}
          >
            {showUndated ? "▾" : "▸"} Open, no date ({undated.length})
          </button>
          {showUndated && (
            <ul id={undatedId} className={styles.list}>
              {undated.map((t) => (
                <TaskRow key={t.id} task={t} today={today} onOpen={onOpen} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
