import { useState } from "react";
import type { Task } from "@job-tracker/shared";
import { Badge } from "./ui/Badge";
import { TaskAttribution } from "./TaskAttribution";
import styles from "./TasksTable.module.css";

type SortCol = "title" | "status" | "dueDate";

interface Props {
  tasks: Task[];
  onRowClick: (task: Task) => void;
  onDelete?: (task: Task) => void;
  showProject?: boolean;
  getProjectName?: (projectId: number) => string;
}

const STATUS_RANK: Record<Task["status"], number> = { todo: 0, in_progress: 1, done: 2 };

export function TasksTable({ tasks, onRowClick, onDelete, showProject, getProjectName }: Props) {
  // Default: status order (todo, in progress), then title.
  const [sortCol, setSortCol] = useState<SortCol>("status");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [showDone, setShowDone] = useState(false);

  const toggleSort = (col: SortCol) => {
    if (sortCol === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortCol(col); setSortDir("asc"); }
  };

  const arrow = (col: SortCol) => sortCol === col ? (sortDir === "asc" ? " ↑" : " ↓") : "";

  const compare = (a: Task, b: Task): number => {
    let primary = 0;
    if (sortCol === "status") primary = STATUS_RANK[a.status] - STATUS_RANK[b.status];
    else if (sortCol === "title") primary = a.title.localeCompare(b.title);
    else if (sortCol === "dueDate") primary = (a.dueDate ?? "").localeCompare(b.dueDate ?? "");
    if (sortDir === "desc") primary = -primary;
    return primary || a.title.localeCompare(b.title);
  };

  const open = tasks.filter((t) => t.status !== "done").sort(compare);
  const done = tasks.filter((t) => t.status === "done").sort(compare);
  const colSpan = 3 + (showProject ? 1 : 0) + (onDelete ? 1 : 0);

  const renderRow = (t: Task) => (
    <tr key={t.id} className={styles.row} onClick={() => onRowClick(t)}>
      <td>
        <span className={styles.titleCell}>
          {t.title}
          {t.prStates && t.prStates.length > 0 && (
            <span className={t.prStates.includes("open") ? styles.prOpen : styles.prMerged}>
              {t.prStates.includes("open") ? "PR open" : "PR merged"}
            </span>
          )}
          {t.status === "done" && t.hasTime === false && (
            <span className={styles.noTime} title="Done but not in any time entry">No time</span>
          )}
          <TaskAttribution task={t} compact />
        </span>
      </td>
      {showProject && <td>{t.projectId ? (getProjectName?.(t.projectId) ?? `#${t.projectId}`) : "General"}</td>}
      <td>{t.dueDate ?? "—"}</td>
      <td><Badge value={t.status} /></td>
      {onDelete && (
        <td>
          <button
            className={styles.deleteBtn}
            onClick={(e) => { e.stopPropagation(); onDelete(t); }}
            title="Delete task"
          >
            ✕
          </button>
        </td>
      )}
    </tr>
  );

  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th className={styles.sortable} onClick={() => toggleSort("title")}>Title{arrow("title")}</th>
          {showProject && <th>Project</th>}
          <th className={styles.sortable} onClick={() => toggleSort("dueDate")}>Due{arrow("dueDate")}</th>
          <th className={styles.sortable} onClick={() => toggleSort("status")}>Status{arrow("status")}</th>
          {onDelete && <th />}
        </tr>
      </thead>
      <tbody>
        {open.map(renderRow)}
        {open.length === 0 && (
          <tr>
            <td colSpan={colSpan} className={styles.empty}>
              {tasks.length === 0 ? "No tasks yet." : "No open tasks."}
            </td>
          </tr>
        )}
      </tbody>
      {done.length > 0 && (
        <tbody>
          <tr>
            <td colSpan={colSpan} className={styles.doneToggleCell}>
              <button
                type="button"
                className={styles.doneToggle}
                aria-expanded={showDone}
                onClick={() => setShowDone((v) => !v)}
              >
                {showDone ? "▾" : "▸"} Done ({done.length})
              </button>
            </td>
          </tr>
          {showDone && done.map(renderRow)}
        </tbody>
      )}
    </table>
  );
}
