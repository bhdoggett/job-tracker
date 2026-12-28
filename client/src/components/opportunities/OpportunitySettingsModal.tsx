import { useEffect, useState } from "react";
import type { OpportunityQuery } from "@job-tracker/shared";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Input, Textarea } from "../ui/Input";
import { opportunitiesApi, type SettingsInput } from "../../api/opportunities";
import styles from "./OpportunitySettingsModal.module.css";

interface Props {
  onClose: () => void;
  onSaved: () => void;
  onRescore: () => void;
}

interface QueryRow {
  label: string;
  query: string;
  domains: string;
}

const toRow = (q: OpportunityQuery): QueryRow => ({
  label: q.label,
  query: q.query,
  domains: (q.includeDomains ?? []).join(", "),
});

const toQuery = (r: QueryRow): OpportunityQuery => {
  const domains = r.domains.split(/[,\s]+/).map((d) => d.trim()).filter(Boolean);
  return { label: r.label.trim(), query: r.query.trim(), ...(domains.length ? { includeDomains: domains } : {}) };
};

export function OpportunitySettingsModal({ onClose, onSaved, onRescore }: Props) {
  const [form, setForm] = useState<Omit<SettingsInput, "queries"> | null>(null);
  const [rows, setRows] = useState<QueryRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [swampPath, setSwampPath] = useState("");

  useEffect(() => {
    opportunitiesApi
      .settings()
      .then(({ queries, updatedAt: _u, ...rest }) => {
        setForm(rest);
        setRows(queries.map(toRow));
      })
      .catch((e) => setError(e.message));
  }, []);

  const importSwamp = async () => {
    setError(null);
    setNote(null);
    try {
      const imported = await opportunitiesApi.importSwamp(swampPath.trim() || undefined);
      setRows(imported.queries.map(toRow));
      setForm((f) =>
        f && {
          ...f,
          candidate: imported.candidate ?? f.candidate,
          priorities: imported.priorities ?? f.priorities,
          location: imported.location ?? f.location,
        }
      );
      setNote(`Filled in ${imported.queries.length} searches from the swamp workflow. Review, then Save.`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    setError(null);
    try {
      const queries = rows.filter((r) => r.query.trim()).map(toQuery);
      await opportunitiesApi.saveSettings({ ...form, queries });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const setRow = (i: number, patch: Partial<QueryRow>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <Modal title="Opportunity settings" onClose={onClose} size="wide">
      {!form ? (
        <p className={styles.muted}>{error ?? "Loading…"}</p>
      ) : (
        <div className={styles.form}>
          <section className={styles.import}>
            <div className={styles.importRow}>
              <Input
                label="Import from a swamp job-search workflow"
                placeholder="~/.swamp/workspaces/job-search/workflows/workflow-job-search.yaml"
                value={swampPath}
                onChange={(e) => setSwampPath(e.target.value)}
              />
              <Button variant="secondary" onClick={importSwamp}>Import</Button>
            </div>
          </section>

          <section>
            <h3 className={styles.heading}>Searches</h3>
            <p className={styles.help}>Each search runs every time. Sites limit it to those domains (comma separated).</p>
            {rows.map((r, i) => (
              <div key={i} className={styles.queryRow}>
                <input
                  className={styles.label}
                  aria-label="Label"
                  placeholder="label"
                  value={r.label}
                  onChange={(e) => setRow(i, { label: e.target.value })}
                />
                <input
                  className={styles.query}
                  aria-label="Search"
                  placeholder="Junior web developer at a nonprofit, remote"
                  value={r.query}
                  onChange={(e) => setRow(i, { query: e.target.value })}
                />
                <input
                  className={styles.domains}
                  aria-label="Sites"
                  placeholder="sites (optional)"
                  value={r.domains}
                  onChange={(e) => setRow(i, { domains: e.target.value })}
                />
                <button
                  type="button"
                  className={styles.remove}
                  aria-label="Remove search"
                  onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </div>
            ))}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setRows((rs) => [...rs, { label: `search ${rs.length + 1}`, query: "", domains: "" }])}
            >
              Add search
            </Button>
          </section>

          <section>
            <h3 className={styles.heading}>About you</h3>
            <p className={styles.help}>Claude reads these to judge each listing. Stored only in your local database.</p>
            <Textarea
              label="Who is applying (skills, experience, projects)"
              rows={5}
              value={form.candidate}
              onChange={(e) => setForm({ ...form, candidate: e.target.value })}
            />
            <Textarea
              label="What you want and what you avoid"
              rows={4}
              value={form.priorities}
              onChange={(e) => setForm({ ...form, priorities: e.target.value })}
            />
            <Input
              label="Where you live or want to work"
              placeholder="City, State, Country"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
            />
          </section>

          <section className={styles.numbers}>
            <Input
              label="Treat listings older than (days) as unconfirmed"
              type="number"
              min={1}
              max={365}
              value={form.maxAgeDays}
              onChange={(e) => setForm({ ...form, maxAgeDays: Number(e.target.value) || 1 })}
            />
            <Input
              label="Search again every (days, 0 = only by hand)"
              type="number"
              min={0}
              max={60}
              value={form.autoRunDays}
              onChange={(e) => setForm({ ...form, autoRunDays: Math.max(0, Number(e.target.value) || 0) })}
            />
          </section>

          {note && <p className={styles.note}>{note}</p>}
          {error && <p className={styles.error}>{error}</p>}

          <div className={styles.footer}>
            <Button
              variant="secondary"
              title="Ask Claude to judge every listing again, e.g. after changing what you want"
              onClick={() => {
                onRescore();
                onClose();
              }}
            >
              Re-score all
            </Button>
            <div className={styles.spacer} />
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
