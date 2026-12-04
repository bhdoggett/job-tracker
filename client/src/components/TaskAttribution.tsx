import type { Task } from "@job-tracker/shared";
import styles from "./TaskAttribution.module.css";

interface Props {
  task: Task;
  /** Badge only, for table rows. */
  compact?: boolean;
}

/** Shows which agent added a task, and where the follow-up came from. */
export function TaskAttribution({ task, compact }: Props) {
  if (!task.createdBy) return null;

  if (compact) {
    return <span className={styles.badge}>by {task.createdBy}</span>;
  }

  const ref = task.sourceRef;
  return (
    <span className={styles.attribution}>
      <span className={styles.badge}>Added by {task.createdBy}</span>
      {ref &&
        (/^https?:\/\//i.test(ref) ? (
          <a className={styles.ref} href={ref} target="_blank" rel="noreferrer">
            {ref}
          </a>
        ) : (
          <code className={styles.ref}>{ref}</code>
        ))}
    </span>
  );
}
