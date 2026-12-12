import { useEffect, useState } from "react";
import type { ActivityItem } from "@job-tracker/shared";
import { activityApi, type ActivityResponse } from "../../api/activity";
import { HOST_LABELS } from "../../lib/hostLabel";
import styles from "./DayActivity.module.css";

const KIND_LABELS: Record<ActivityItem["kind"], string> = {
  commit: "Commit",
  pr_opened: "Opened",
  pr_merged: "Merged",
  approved: "Approved",
};

const KIND_CLASSES: Record<ActivityItem["kind"], string> = {
  commit: styles.commit,
  pr_opened: styles.opened,
  pr_merged: styles.merged,
  approved: styles.approved,
};

/** "9:42 AM" in the user's locale and time zone. */
function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

interface Props {
  /** YYYY-MM-DD */
  date: string;
  onPick: (item: ActivityItem) => void;
}

/** The user's commits and PR events for a day, as a timeline; click one to use it. */
export function DayActivity({ date, onPick }: Props) {
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [failed, setFailed] = useState(false);
  /** The picked project pill; null shows every project. */
  const [projectId, setProjectId] = useState<number | null>(null);

  useEffect(() => {
    let stale = false;
    setData(null);
    setFailed(false);
    activityApi
      .forDay(date)
      .then((r) => !stale && setData(r))
      .catch(() => !stale && setFailed(true));
    return () => {
      stale = true;
    };
  }, [date]);

  const allItems = [...(data?.items ?? [])].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  // One pill per project with activity this day, A to Z.
  const projects = new Map<number, string>();
  for (const item of allItems) {
    if (item.projectId !== null) projects.set(item.projectId, item.projectName ?? "Project");
  }
  const pills = [...projects.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  // A pick with nothing on this day (e.g. after changing day) shows everything.
  const activeProject = projectId !== null && projects.has(projectId) ? projectId : null;
  const items = activeProject === null ? allItems : allItems.filter((i) => i.projectId === activeProject);

  return (
    <div className={styles.wrap}>
      <div className={styles.header}>
        <h3 className={styles.title} id={`activity-${date}`}>
          Your activity
        </h3>
        {pills.length > 1 && (
          <div className={styles.pills} role="group" aria-label="Filter by project">
            <button
              type="button"
              className={styles.pill}
              aria-pressed={activeProject === null}
              onClick={() => setProjectId(null)}
            >
              All
            </button>
            {pills.map(([id, name]) => (
              <button
                key={id}
                type="button"
                className={styles.pill}
                aria-pressed={activeProject === id}
                onClick={() => setProjectId(activeProject === id ? null : id)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
      </div>
      {failed ? (
        <p className={styles.muted}>Activity unavailable</p>
      ) : !data ? (
        <p className={styles.muted}>Loading…</p>
      ) : items.length === 0 ? (
        <p className={styles.muted}>No activity this day</p>
      ) : (
        <ol className={styles.timeline} aria-labelledby={`activity-${date}`}>
          {items.map((item, i) => (
            <li key={`${item.kind}:${item.url}:${i}`} className={`${styles.event} ${KIND_CLASSES[item.kind]}`} data-kind={item.kind}>
              <time className={styles.time} dateTime={item.at}>
                {timeOf(item.at)}
              </time>
              <span className={styles.dot} aria-hidden="true" />
              <button
                type="button"
                className={styles.item}
                onClick={() => onPick(item)}
                title={item.branch ? `on ${item.branch}` : undefined}
              >
                <span className={styles.line}>
                  <span className={styles.kind} data-testid="kind">
                    {KIND_LABELS[item.kind]}
                  </span>{" "}
                  <span className={styles.itemTitle}>{item.title}</span>
                </span>
                <span className={styles.repo}>{item.repo.split("/")[1] ?? item.repo}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {data?.unavailable.map((host) => (
        <p key={host} className={styles.muted}>
          {HOST_LABELS[host]} activity unavailable
        </p>
      ))}
    </div>
  );
}
