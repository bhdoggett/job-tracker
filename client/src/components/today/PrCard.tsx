import { useEffect, useRef, useState } from "react";
import type { PullRequestSummary, Task, TaskWithProject } from "@job-tracker/shared";
import { tasksApi } from "../../api/tasks";
import { pullRequestsApi } from "../../api/pull-requests";
import { timeEntriesApi } from "../../api/time-entries";
import { Badge } from "../ui/Badge";
import { TaskModal } from "../TaskModal";
import { TaskCombobox } from "./TaskCombobox";
import styles from "./PrCard.module.css";

type MergedTask = TaskWithProject & { pullRequests: PullRequestSummary[] };

interface Props {
  unlinkedPrs: PullRequestSummary[];
  mergedOpenTasks: MergedTask[];
  onChanged: () => void;
}

/** `spfio-core #1557 Title`, linking to the PR on its host. */
export function PrLink({ pr }: { pr: PullRequestSummary }) {
  return (
    <a className={styles.prLink} href={pr.url} target="_blank" rel="noreferrer">
      <span className={styles.repo}>
        {pr.repo.split("/")[1]} #{pr.number}
      </span>{" "}
      {pr.title}
    </a>
  );
}

function LinkExisting({ pr, onLinked }: { pr: PullRequestSummary; onLinked: () => void }) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (pr.projectId === null) return;
    tasksApi
      .list({ projectId: pr.projectId })
      .then((all) => setTasks(all.filter((t) => t.status !== "done")))
      .catch(() => setTasks([]));
  }, [pr.projectId]);

  if (tasks === null) return <p className={styles.muted}>Loading tasks…</p>;

  const link = async (task: Task | null) => {
    if (!task) return;
    try {
      await pullRequestsApi.link(pr.id, task.id);
      onLinked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not link the task");
    }
  };

  return (
    <div className={styles.linkExisting}>
      <TaskCombobox
        tasks={tasks}
        value={null}
        onChange={link}
        onCreate={(title) => tasksApi.create({ title, projectId: pr.projectId, status: "todo" })}
      />
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

type PrSort = "updated" | "repo";

const SORT_OPTIONS: { value: PrSort; label: string }[] = [
  { value: "updated", label: "Recently updated" },
  { value: "repo", label: "Repo" },
];

const SORT_KEY = "jobz.today.prSort";

/** The saved sort, or the default. localStorage can be missing (tests) or blocked. */
function loadSort(): PrSort {
  try {
    const saved = globalThis.localStorage?.getItem(SORT_KEY);
    return saved === "repo" ? "repo" : "updated";
  } catch {
    return "updated";
  }
}

function saveSort(sort: PrSort) {
  try {
    globalThis.localStorage?.setItem(SORT_KEY, sort);
  } catch {
    // Not saved; the choice still applies until the page reloads.
  }
}

/**
 * PRs arrive most recently updated first. Sorting by repo uses the name shown on each row
 * and keeps that order inside each repo.
 */
function sortPrs(prs: PullRequestSummary[], sort: PrSort): PullRequestSummary[] {
  if (sort === "updated") return prs;
  const name = (pr: PullRequestSummary) => pr.repo.split("/")[1] ?? pr.repo;
  return [...prs].sort((a, b) => name(a).localeCompare(name(b)));
}

function SortMenu({ value, onChange }: { value: PrSort; onChange: (sort: PrSort) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className={styles.sortMenu} ref={ref}>
      <button
        type="button"
        className={styles.menuButton}
        aria-label="Sort pull requests"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        …
      </button>
      {open && (
        <div className={styles.menu} role="menu" aria-label="Sort by">
          <p className={styles.menuLabel}>Sort by</p>
          {SORT_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={value === o.value}
              className={styles.menuItem}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              <span className={styles.check} aria-hidden="true">
                {value === o.value ? "✓" : ""}
              </span>
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** PRs no task covers yet, and open tasks whose PRs all merged. Hidden when there are none. */
export function PrCard({ unlinkedPrs, mergedOpenTasks, onChanged }: Props) {
  const [adding, setAdding] = useState<PullRequestSummary | null>(null);
  const [linking, setLinking] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A task just marked done that is in no time entry: shown in its modal with the warning.
  const [noTimeTask, setNoTimeTask] = useState<Task | null>(null);
  const [sort, setSort] = useState<PrSort>(loadSort);

  if (unlinkedPrs.length === 0 && mergedOpenTasks.length === 0 && !noTimeTask) return null;

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  };

  const markDone = async (taskId: number) => {
    setError(null);
    try {
      const done = await tasksApi.update(taskId, { status: "done" });
      const logs = done.projectId === null ? [] : await timeEntriesApi.list({ taskId });
      if (done.projectId !== null && logs.length === 0) {
        // Refresh once the modal closes, so the card doesn't unmount it.
        setNoTimeTask(done);
        return;
      }
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  };

  return (
    <section className={styles.card} aria-label="Pull requests">
      <div className={styles.header}>
        <h2 className={styles.title}>Pull requests</h2>
        {unlinkedPrs.length > 1 && (
          <SortMenu
            value={sort}
            onChange={(next) => {
              setSort(next);
              saveSort(next);
            }}
          />
        )}
      </div>

      {sortPrs(unlinkedPrs, sort).map((pr) => (
        <div key={pr.id} className={styles.row}>
          <div className={styles.main}>
            <PrLink pr={pr} />
            <Badge value={pr.state} />
            {!pr.authorIsMe && <span className={styles.muted}>you approved</span>}
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={() => setAdding(pr)}>
              + Add task
            </button>
            <button type="button" className={styles.secondary} onClick={() => setLinking(linking === pr.id ? null : pr.id)}>
              Link to existing
            </button>
            <button type="button" className={styles.secondary} onClick={() => act(() => pullRequestsApi.dismiss(pr.id))}>
              Dismiss
            </button>
          </div>
          {linking === pr.id && (
            <LinkExisting
              pr={pr}
              onLinked={() => {
                setLinking(null);
                onChanged();
              }}
            />
          )}
        </div>
      ))}

      {mergedOpenTasks.map((t) => (
        <div key={`task-${t.id}`} className={`${styles.row} ${styles.merged}`}>
          <div className={styles.main}>
            <span className={styles.taskTitle}>{t.title}</span>
            <span className={styles.muted}>
              {t.pullRequests.every((p) => p.state === "declined") ? "PRs declined" : "PRs merged"}: mark done?
            </span>
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={() => markDone(t.id)}>
              Mark done
            </button>
            <button type="button" className={styles.secondary} onClick={() => act(() => tasksApi.keepOpen(t.id))}>
              Keep open
            </button>
          </div>
        </div>
      ))}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {adding && (
        <TaskModal
          task={null}
          projectId={adding.projectId}
          initialTitle={adding.title}
          onClose={() => setAdding(null)}
          onSaved={(created) => act(() => pullRequestsApi.link(adding.id, created.id))}
          onDeleted={() => {}}
        />
      )}

      {noTimeTask && (
        <TaskModal
          task={noTimeTask}
          onClose={() => {
            setNoTimeTask(null);
            onChanged();
          }}
          onSaved={() => {}}
          onDeleted={() => {}}
        />
      )}
    </section>
  );
}
