import { useEffect, useState } from "react";
import type { TimeEntry } from "@job-tracker/shared";
import { timeEntriesApi } from "../api/time-entries";
import { Button } from "./ui/Button";
import styles from "./NoTimeWarning.module.css";

interface Props {
  taskId: number;
  projectId: number;
  /** Called after the task was added to an entry. */
  onAdded: () => void;
}

const RECENT = 10;

export function entryLabel(e: TimeEntry): string {
  const date = e.startedAt
    ? new Date(e.startedAt).toLocaleDateString(undefined, { timeZone: "UTC" })
    : new Date(e.createdAt).toLocaleDateString();
  const hours = ((e.durationMin ?? 0) / 60).toFixed(2);
  const notes = e.notes ? ` · ${e.notes.length > 40 ? `${e.notes.slice(0, 40)}…` : e.notes}` : "";
  return `${date} · ${hours}h${notes}`;
}

/** Shown for a done task that is in no time entry: offers to add it to one of the project's recent entries. */
export function NoTimeWarning({ taskId, projectId, onAdded }: Props) {
  const [entries, setEntries] = useState<TimeEntry[] | null>(null);
  const [entryId, setEntryId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    timeEntriesApi
      .list({ projectId })
      .then((all) => {
        const recent = all.slice(0, RECENT);
        setEntries(recent);
        setEntryId(recent[0] ? String(recent[0].id) : "");
      })
      .catch(() => setEntries([]));
  }, [projectId]);

  const add = async () => {
    setError(null);
    setBusy(true);
    try {
      await timeEntriesApi.addTask(parseInt(entryId, 10), taskId);
      onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the task");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.warning} role="status">
      <p className={styles.message}>This task is done but isn't in any time entry.</p>
      {entries === null ? null : entries.length === 0 ? (
        <p className={styles.hint}>This project has no time entries yet. Use Log time to add one.</p>
      ) : (
        <div className={styles.row}>
          <select
            className={styles.select}
            aria-label="Time entry"
            value={entryId}
            onChange={(e) => setEntryId(e.target.value)}
          >
            {entries.map((e) => (
              <option key={e.id} value={e.id}>{entryLabel(e)}</option>
            ))}
          </select>
          <Button type="button" size="sm" onClick={add} disabled={busy || !entryId}>
            Add to entry
          </Button>
        </div>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
