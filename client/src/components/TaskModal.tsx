import { useEffect, useState } from "react";
import type { Project, PullRequestSummary, Task, TimeEntry } from "@job-tracker/shared";
import { tasksApi } from "../api/tasks";
import { pullRequestsApi } from "../api/pull-requests";
import { PrLink } from "./today/PrCard";
import { timeEntriesApi } from "../api/time-entries";
import { Modal } from "./ui/Modal";
import { Button } from "./ui/Button";
import { Badge } from "./ui/Badge";
import { Input, Select, Textarea } from "./ui/Input";
import { TaskAttribution } from "./TaskAttribution";
import styles from "./TaskModal.module.css";
import { projectLabel } from "../lib/projectLabel";

interface Props {
  /** The task to show, or null to add a new one. */
  task: Task | null;
  /** Project a new task is added to (null for a business task). */
  projectId?: number | null;
  /** When adding, offer a project picker over these (otherwise `projectId` is used). */
  projects?: Project[];
  onClose: () => void;
  /** Called with the created or updated task; the modal then closes. */
  onSaved: (task: Task) => void;
  onDeleted: (task: Task) => void;
  /** Extra items for the detail view's meta row, e.g. a project link. */
  meta?: React.ReactNode;
  /** Extra controls under the details, e.g. a "Log time" button. */
  actions?: React.ReactNode;
  /** Title to start with when adding, e.g. a PR's title. */
  initialTitle?: string;
}

const formFor = (t: Task | null, initialTitle = "") => ({
  title: t?.title ?? initialTitle,
  description: t?.description ?? "",
  status: t?.status ?? ("todo" as Task["status"]),
  dueDate: t?.dueDate ?? "",
});

/** View a task (with its time logs), switch to Edit, save or delete; or add a new task. */
export function TaskModal({ task, projectId = null, projects, onClose, onSaved, onDeleted, meta, actions, initialTitle }: Props) {
  const [editingTaskMode, setEditingTaskMode] = useState(task === null);
  const [taskForm, setTaskForm] = useState(() => formFor(task, initialTitle));
  const [newProjectId, setNewProjectId] = useState(projectId === null ? "" : String(projectId));
  const [taskTimeLogs, setTaskTimeLogs] = useState<TimeEntry[]>([]);
  const [loadingTaskLogs, setLoadingTaskLogs] = useState(task !== null);
  const [prs, setPrs] = useState<(PullRequestSummary & { linkKind: "work" | "origin" })[]>([]);

  useEffect(() => {
    if (!task) return;
    setLoadingTaskLogs(true);
    timeEntriesApi.list({ taskId: task.id }).then(setTaskTimeLogs).catch(() => setTaskTimeLogs([])).finally(() => setLoadingTaskLogs(false));
    pullRequestsApi.forTask(task.id).then(setPrs).catch(() => setPrs([]));
  }, [task?.id]);

  const unlink = async (prId: number) => {
    if (!task) return;
    await pullRequestsApi.unlink(prId, task.id);
    setPrs((list) => list.filter((p) => p.id !== prId));
  };

  const prList = (editing: boolean) =>
    prs.length > 0 && (
      <div className={styles.prs}>
        <span className={styles.taskTimeLogsTitle}>Pull requests</span>
        <ul className={styles.prList}>
          {prs.map((pr) => (
            <li key={pr.id} className={styles.prItem}>
              <PrLink pr={pr} />
              <Badge value={pr.state} />
              {pr.linkKind === "origin" && (
                <span className={styles.prKind} title="This task was found while working on this PR">found in</span>
              )}
              {editing && (
                <button
                  type="button"
                  className={styles.unlink}
                  onClick={() => unlink(pr.id)}
                  aria-label={`Unlink ${pr.repo.split("/")[1]} #${pr.number}`}
                >
                  Unlink
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    );

  const handleDeleteTask = async (t: Task) => {
    if (!confirm(`Delete "${t.title}"?`)) return;
    await tasksApi.delete(t.id);
    onDeleted(t);
    onClose();
  };

  const handleSubmitTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (task) {
      const updated = await tasksApi.update(task.id, { ...taskForm, dueDate: taskForm.dueDate || null });
      onSaved(updated);
    } else {
      const created = await tasksApi.create({
        ...taskForm,
        description: taskForm.description || null,
        projectId: newProjectId ? parseInt(newProjectId, 10) : null,
        dueDate: taskForm.dueDate || null,
      });
      onSaved(created);
    }
    onClose();
  };

  return (
    <Modal
      title={task ? task.title : "Add Task"}
      onClose={onClose}
      headerSlot={task && (
        <button className={styles.editToggle} onClick={() => setEditingTaskMode((v) => !v)}>
          {editingTaskMode ? "Done" : "Edit"}
        </button>
      )}
    >
      {(!task || editingTaskMode) ? (
        <form onSubmit={handleSubmitTask}>
          <Input
            label="Title"
            value={taskForm.title}
            onChange={(e) =>
              setTaskForm((f) => ({ ...f, title: e.target.value }))
            }
            required
          />
          <Textarea
            label="Description"
            value={taskForm.description}
            onChange={(e) =>
              setTaskForm((f) => ({ ...f, description: e.target.value }))
            }
          />
          {!task && projects && (
            <Select
              label="Project"
              value={newProjectId}
              onChange={(e) => setNewProjectId(e.target.value)}
            >
              <option value="">General — no specific project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{projectLabel(p)}</option>
              ))}
            </Select>
          )}
          <Input
            label="Due Date (optional)"
            type="date"
            value={taskForm.dueDate}
            onChange={(e) => setTaskForm((f) => ({ ...f, dueDate: e.target.value }))}
          />
          <Select
            label="Status"
            value={taskForm.status}
            onChange={(e) =>
              setTaskForm((f) => ({
                ...f,
                status: e.target.value as Task["status"],
              }))
            }
          >
            <option value="todo">To Do</option>
            <option value="in_progress">In Progress</option>
            <option value="done">Done</option>
          </Select>
          {task && prList(true)}
          <div className={styles.formActions}>
            <Button type="submit">{task ? "Save Changes" : "Add Task"}</Button>
            {task && (
              <Button type="button" onClick={() => handleDeleteTask(task)}>Delete</Button>
            )}
          </div>
        </form>
      ) : (
        <div className={styles.taskDetailView}>
          <div className={styles.taskDetailMeta}>
            <Badge value={task.status} />
            {meta}
            {task.dueDate && (
              <span className={styles.dueDate}>Due {task.dueDate}</span>
            )}
            <TaskAttribution task={task} />
          </div>
          {task.description && (
            <p className={styles.taskDescription}>{task.description}</p>
          )}
          {actions && <div className={styles.actions}>{actions}</div>}
          {prList(false)}
          <div className={styles.taskTimeLogs}>
            <div className={styles.taskTimeLogsHeader}>
              <span className={styles.taskTimeLogsTitle}>Time Logs</span>
              {taskTimeLogs.length > 0 && (
                <span className={styles.taskTimeLogsTotal}>
                  {((taskTimeLogs.reduce((s, e) => s + (e.durationMin ?? 0), 0)) / 60).toFixed(1)}h
                </span>
              )}
            </div>
            {loadingTaskLogs ? (
              <p className={styles.empty}>Loading…</p>
            ) : taskTimeLogs.length === 0 ? (
              <p className={styles.empty}>No time logged for this task.</p>
            ) : (
              <div className={styles.taskTimeLogsList}>
                {taskTimeLogs.map((entry) => (
                  <div key={entry.id} className={styles.card}>
                    <span className={styles.entryDate}>
                      {entry.startedAt ? new Date(entry.startedAt).toLocaleDateString(undefined, { timeZone: "UTC" }) : "—"}
                    </span>
                    <span className={styles.entryHours}>
                      {((entry.durationMin ?? 0) / 60).toFixed(2)}h
                    </span>
                    <span className={styles.entryNotes}>{entry.notes ?? "—"}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
