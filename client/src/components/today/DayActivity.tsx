import { useEffect, useState } from "react";
import type { ActivityItem } from "@job-tracker/shared";
import { activityApi, type ActivityResponse } from "../../api/activity";
import { HOST_LABELS } from "../../lib/hostLabel";
import styles from "./DayActivity.module.css";

/** "commit · fix: thing", "opened #44 Column scroll", "merged #44 …", "approved #12 …" */
function describe(item: ActivityItem): string {
  switch (item.kind) {
    case "commit":
      return `commit · ${item.title}`;
    case "pr_opened":
      return `opened ${item.title}`;
    case "pr_merged":
      return `merged ${item.title}`;
    case "approved":
      return `approved ${item.title}`;
  }
}

interface Props {
  /** YYYY-MM-DD */
  date: string;
  onPick: (item: ActivityItem) => void;
}

/** The user's commits and PR events for a day, grouped by repo; click one to use it. */
export function DayActivity({ date, onPick }: Props) {
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [failed, setFailed] = useState(false);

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

  const groups = new Map<string, ActivityItem[]>();
  for (const item of data?.items ?? []) {
    const name = item.repo.split("/")[1];
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }

  return (
    <div className={styles.wrap}>
      <h3 className={styles.title}>Your activity</h3>
      {failed ? (
        <p className={styles.muted}>Activity unavailable</p>
      ) : !data ? (
        <p className={styles.muted}>Loading…</p>
      ) : groups.size === 0 ? (
        <p className={styles.muted}>No activity this day</p>
      ) : (
        [...groups.entries()].map(([repo, items]) => (
          <div key={repo} role="group" aria-label={repo} className={styles.group}>
            <span className={styles.repo}>{repo}</span>
            {items.map((item, i) => (
              <button
                key={`${item.kind}:${item.url}:${i}`}
                type="button"
                className={styles.item}
                onClick={() => onPick(item)}
                title={item.branch ? `on ${item.branch}` : undefined}
              >
                {describe(item)}
              </button>
            ))}
          </div>
        ))
      )}
      {data?.unavailable.map((host) => (
        <p key={host} className={styles.muted}>
          {HOST_LABELS[host]} activity unavailable
        </p>
      ))}
    </div>
  );
}
