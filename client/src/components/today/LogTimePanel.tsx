import { useEffect, useRef, useState } from "react";
import type { ActivityItem, Project, Task } from "@job-tracker/shared";
import { tasksApi } from "../../api/tasks";
import { timeEntriesApi } from "../../api/time-entries";
import { Button } from "../ui/Button";
import { TaskCombobox, sortTasksForPicker } from "./TaskCombobox";
import { DayActivity } from "./DayActivity";
import styles from "./LogTimePanel.module.css";

/** Positive decimal hours ("1.5" or "1,5") to whole minutes; null when invalid. */
export function parseHours(input: string): number | null {
  const s = input.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return null;
  const minutes = Math.round(parseFloat(s) * 60);
  return minutes > 0 ? minutes : null;
}

const RECENT_DAYS = 30;

const DAY_LABEL = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** "2026-12-04" -> "Fri, Dec 4" */
export function formatDay(date: string): string {
  return DAY_LABEL.format(new Date(`${date}T00:00:00Z`));
}

interface Props {
  projects: Project[];
  defaultProjectId: number | null;
  /** YYYY-MM-DD the entry is logged for. */
  date: string;
  /** Set when "Log time" is clicked on a task elsewhere on the page. */
  prefill: { projectId: number; task: Task } | null;
  onLogged: () => void;
}

export function LogTimePanel({ projects, defaultProjectId, date, prefill, onLogged }: Props) {
  const hoursRef = useRef<HTMLInputElement>(null);
  const [projectId, setProjectId] = useState<number | null>(defaultProjectId ?? projects[0]?.id ?? null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [task, setTask] = useState<Task | null>(null);
  const [hours, setHours] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Bumped to reset the combobox's typed text after logging.
  const [pickerKey, setPickerKey] = useState(0);

  useEffect(() => {
    if (projectId === null && (defaultProjectId ?? projects[0]?.id)) {
      setProjectId(defaultProjectId ?? projects[0].id);
    }
  }, [defaultProjectId, projects, projectId]);

  useEffect(() => {
    if (!prefill) return;
    setProjectId(prefill.projectId);
    setTask(prefill.task);
    hoursRef.current?.focus();
    setPickerKey((k) => k + 1);
  }, [prefill]);

  useEffect(() => {
    if (projectId === null) return;
    let cancelled = false;
    const since = Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000;
    Promise.all([tasksApi.list({ projectId }), timeEntriesApi.list({ projectId })])
      .then(([all, entries]) => {
        if (cancelled) return;
        const recent = new Set(
          entries
            .filter((e) => e.startedAt && Date.parse(e.startedAt) >= since)
            .flatMap((e) => e.taskIds ?? [])
        );
        setTasks(sortTasksForPicker(all.filter((t) => t.status !== "done"), recent));
      })
      .catch(console.error);
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const minutes = parseHours(hours);

  const handleProjectChange = (id: number) => {
    setProjectId(id);
    setTask(null);
    setPickerKey((k) => k + 1);
  };

  const handleCreate = async (title: string): Promise<Task> => {
    if (projectId === null) throw new Error("Choose a project first");
    const created = await tasksApi.create({ projectId, title, status: "todo" });
    setTasks((prev) => [...prev, created]);
    return created;
  };

  /** Adds the item to Notes (once) and picks its task when it is one of this project's. */
  const handlePick = (item: ActivityItem) => {
    setNotes((current) => {
      const parts = current.split(";").map((p) => p.trim()).filter(Boolean);
      return parts.includes(item.title) ? current : [...parts, item.title].join("; ");
    });
    const match = tasks.find((t) => item.taskIds.includes(t.id));
    if (match) {
      setTask(match);
      setPickerKey((k) => k + 1);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (projectId === null || minutes === null) return;
    setSaving(true);
    setError(null);
    try {
      await timeEntriesApi.create({
        projectId,
        taskIds: task ? [task.id] : [],
        startedAt: `${date}T00:00:00.000Z`,
        durationMin: minutes,
        notes: notes.trim() || null,
      });
      setMessage(`Logged ${(minutes / 60).toFixed(2).replace(/\.?0+$/, "")}h on ${formatDay(date)}`);
      setHours("");
      setNotes("");
      setTask(null);
      setPickerKey((k) => k + 1);
      onLogged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log time");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
    <form className={styles.form} onSubmit={handleSubmit}>
      <p className={styles.day}>Logging for {formatDay(date)}</p>
      <select
        className={styles.select}
        aria-label="Project"
        value={projectId ?? ""}
        onChange={(e) => handleProjectChange(Number(e.target.value))}
      >
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>

      <TaskCombobox key={pickerKey} tasks={tasks} value={task} onChange={setTask} onCreate={handleCreate} />

      <div className={styles.row}>
        <input
          className={styles.hours}
          ref={hoursRef}
          aria-label="Hours"
          inputMode="decimal"
          placeholder="Hours"
          value={hours}
          onChange={(e) => {
            setHours(e.target.value);
            setMessage(null);
          }}
        />
        <input
          className={styles.notes}
          aria-label="Notes"
          placeholder="Notes (optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <Button type="submit" size="sm" disabled={minutes === null || projectId === null || saving}>
          Log
        </Button>
      </div>

      {message && <p className={styles.message} role="status">{message}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </form>
    <DayActivity date={date} onPick={handlePick} />
    </>
  );
}
