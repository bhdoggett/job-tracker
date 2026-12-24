import { useCallback, useEffect, useState } from "react";
import { THEME_KEYS, type MonthlyReport, type ProgressLog, type ProgressLogKind, type Project, type ReportMetrics, type ThemeKey } from "@job-tracker/shared";
import { projectsApi } from "../api/projects";
import { progressApi } from "../api/progress";
import { Button } from "../components/ui/Button";
import { Input, Select } from "../components/ui/Input";
import { Markdown } from "../components/Markdown";
import { BarChart } from "../components/charts/BarChart";
import { LineChart } from "../components/charts/LineChart";
import { periodThemes } from "../lib/theme-periods";
import { localToday } from "../lib/localDate";
import styles from "./ProgressPage.module.css";

const LOG_KINDS: { kind: ProgressLogKind; label: string }[] = [
  { kind: "read_teammate_pr", label: "Read a teammate PR" },
  { kind: "bug_without_ai", label: "Fixed a bug without AI" },
];
const GOAL1_TARGET = 5;
const GOAL1_THEMES: ThemeKey[] = ["wrong_layer", "reinvented", "new_concept"];
const OTHER_THEMES = THEME_KEYS.filter((k) => !GOAL1_THEMES.includes(k));

const monthLabel = (month: string, style: "short" | "long" = "short") => {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-US", style === "long" ? { month: "long", year: "numeric" } : { month: "short", year: "2-digit" });
};
const periodLabel = (period: string) => {
  const [y, m] = period.split("-").map(Number);
  const a = new Date(y, m - 1, 1).toLocaleString("en-US", { month: "short" });
  const b = new Date(y, m, 1).toLocaleString("en-US", { month: "short" });
  return `${a}–${b} ${String(y).slice(2)}`;
};
const pct = (n: number) => `${Math.round(n * 100)}%`;
const pick = (reports: MonthlyReport[], key: keyof ReportMetrics) =>
  reports.map((r) => (typeof r.metrics[key] === "number" ? (r.metrics[key] as number) : null));

export function ProgressPage() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [reports, setReports] = useState<MonthlyReport[]>([]);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [logs, setLogs] = useState<ProgressLog[]>([]);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    projectsApi.list().then((all) => {
      const opted = all.filter((p) => p.progressReport);
      setProjects(opted);
      setProjectId(opted[0]?.id ?? null);
    }).catch(console.error);
  }, []);

  const load = useCallback(async (id: number) => {
    const [rows, logRows] = await Promise.all([progressApi.list(id), progressApi.logs(id)]);
    setReports(rows);
    setLogs(logRows);
    setSelectedMonth((current) => (current && rows.some((r) => r.month === current) ? current : rows[rows.length - 1]?.month ?? null));
  }, []);

  useEffect(() => {
    if (projectId !== null) load(projectId).catch(console.error);
  }, [projectId, load]);

  const generate = async () => {
    if (projectId === null) return;
    setGenerating(true);
    setStatus(null);
    try {
      const built = await progressApi.generate(projectId, undefined);
      setStatus({ text: `Built the ${monthLabel(built.month, "long")} report.`, error: false });
      setSelectedMonth(built.month);
      await load(projectId);
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : "Could not build the report", error: true });
    } finally {
      setGenerating(false);
    }
  };

  if (projects === null) return null;
  if (projects.length === 0) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Progress</h1>
        <p className={styles.empty}>
          No project has monthly progress reports on. Turn it on in a project's editor (Projects, then Edit).
        </p>
      </div>
    );
  }

  const labels = reports.map((r) => monthLabel(r.month));
  const selected = reports.find((r) => r.month === selectedMonth) ?? null;
  const periods = periodThemes(reports);
  const periodLabels = periods.map((p) => `${periodLabel(p.period)}${p.partial ? "*" : ""}`);
  const themeSeries = (key: "wrong_layer" | "reinvented" | "new_concept") => periods.map((p) => p.counts[key] ?? null);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Progress</h1>
        {projects.length > 1 && (
          <Select label="" aria-label="Project" value={String(projectId)} onChange={(e) => setProjectId(Number(e.target.value))}>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        )}
        <Button onClick={generate} disabled={generating}>{generating ? "Building…" : "Generate now"}</Button>
        {status && <span className={status.error ? styles.error : styles.status} role="status">{status.text}</span>}
      </header>

      {reports.length === 0 ? (
        <p className={styles.empty}>No reports yet. Generate last month's, or seed the baseline with npm run seed-reports.</p>
      ) : (
        <>
          <section className={styles.charts} aria-label="Charts">
            <BarChart title="Pull requests" labels={labels} series={[
              { label: "Opened", values: pick(reports, "prsOpened"), tone: "primary" },
              { label: "Merged", values: pick(reports, "prsMerged"), tone: "secondary" },
              { label: "Declined", values: pick(reports, "prsDeclined"), tone: "tertiary" },
            ]} />
            <LineChart title="Reviewer comments per PR" labels={labels} series={[
              { label: "Comments per PR", values: pick(reports, "commentsPerPr"), tone: "primary" },
            ]} />
            <LineChart title="Test share of lines added" labels={labels} format={pct} series={[
              { label: "Test share", values: pick(reports, "testShare"), tone: "primary" },
            ]} />
            <LineChart title="Replies tagged [CLAUDE]" labels={labels} format={pct} series={[
              { label: "Tagged share", values: pick(reports, "claudeTaggedShare"), tone: "primary" },
            ]} />
            <BarChart title="Hours" labels={labels} series={[{ label: "Hours", values: pick(reports, "hours"), tone: "primary" }]} />
            <BarChart title="Habits logged" labels={labels} series={[
              { label: "Weeks with a teammate PR read", values: pick(reports, "weeksWithTeammateRead"), tone: "primary" },
              { label: "Bugs fixed without AI", values: pick(reports, "bugsWithoutAi"), tone: "secondary" },
            ]} />
            <LineChart title="Goal 1 themes by period" labels={periodLabels} threshold={GOAL1_TARGET} series={[
              { label: "wrong_layer", values: themeSeries("wrong_layer"), tone: "primary" },
              { label: "reinvented", values: themeSeries("reinvented"), tone: "secondary" },
              { label: "new_concept", values: themeSeries("new_concept"), tone: "tertiary" },
            ]} />
          </section>
          <figure className={styles.themeTable}>
            <figcaption className={styles.subhead}>Other themes by period</figcaption>
            <table aria-label="Other themes by period">
              <thead>
                <tr><th scope="col">Theme</th>{periodLabels.map((l) => <th key={l} scope="col">{l}</th>)}</tr>
              </thead>
              <tbody>
                {OTHER_THEMES.map((k) => (
                  <tr key={k}>
                    <th scope="row">{k}</th>
                    {periods.map((p) => <td key={p.period}>{p.counts[k] ?? "—"}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </figure>
          {periods.some((p) => p.partial) && <p className={styles.note}>* Partial period: a month is missing or still counted from the baseline.</p>}

          <section className={styles.report} aria-label="Report">
            <div className={styles.monthBar}>
              <Select label="" aria-label="Month" value={selectedMonth ?? ""} onChange={(e) => setSelectedMonth(e.target.value)}>
                {[...reports].reverse().map((r) => (
                  <option key={r.month} value={r.month}>{monthLabel(r.month, "long")}{r.source === "seed" ? " (baseline)" : ""}</option>
                ))}
              </Select>
              {selected?.themesError && <span className={styles.error}>Themes missing: {selected.themesError}</span>}
            </div>
            {selected && <Markdown text={selected.summaryMd} />}
            {selected?.themes && selected.themes.quotes.length > 0 && (
              <div className={styles.quotes}>
                <h2 className={styles.subhead}>Reviewer quotes</h2>
                <ul>
                  {selected.themes.quotes.map((q, i) => (
                    <li key={i}>
                      <span className={styles.theme}>{q.theme}</span> “{q.text}” <a href={q.url} target="_blank" rel="noopener noreferrer">{q.repo}#{q.prNumber}</a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </>
      )}

      {projectId !== null && <LogForm projectId={projectId} logs={logs} onChange={setLogs} />}
    </div>
  );
}

function LogForm({ projectId, logs, onChange }: { projectId: number; logs: ProgressLog[]; onChange: (logs: ProgressLog[]) => void }) {
  const [kind, setKind] = useState<ProgressLogKind>("read_teammate_pr");
  const [loggedOn, setLoggedOn] = useState(localToday());
  const [note, setNote] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const row = await progressApi.addLog({ projectId, kind, loggedOn, note: note.trim() || null, url: url.trim() || null });
      onChange([row, ...logs]);
      setNote("");
      setUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  };
  const remove = async (id: number) => {
    await progressApi.deleteLog(id);
    onChange(logs.filter((l) => l.id !== id));
  };

  return (
    <section className={styles.logs} aria-label="Habit log">
      <h2 className={styles.subhead}>Log a habit</h2>
      <form className={styles.logForm} onSubmit={submit}>
        <Select label="What" value={kind} onChange={(e) => setKind(e.target.value as ProgressLogKind)}>
          {LOG_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
        </Select>
        <Input label="Date" type="date" value={loggedOn} onChange={(e) => setLoggedOn(e.target.value)} required />
        <Input label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
        <Input label="Link" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="PR URL (optional)" />
        <Button type="submit">Log it</Button>
      </form>
      {error && <p className={styles.error}>{error}</p>}
      {logs.length > 0 && (
        <ul className={styles.logList}>
          {logs.slice(0, 20).map((l) => (
            <li key={l.id}>
              <span className={styles.logDate}>{l.loggedOn}</span>
              <span>{LOG_KINDS.find((k) => k.kind === l.kind)?.label}</span>
              {l.note && <span>{l.note}</span>}
              {l.url && <a href={l.url} target="_blank" rel="noopener noreferrer">link</a>}
              <Button variant="secondary" size="sm" onClick={() => remove(l.id)} aria-label={`Delete log from ${l.loggedOn}`}>Delete</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
