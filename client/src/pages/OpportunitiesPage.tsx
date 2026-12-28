import { useCallback, useEffect, useMemo, useState } from "react";
import type { OpportunitiesResponse, OpportunityStatus } from "@job-tracker/shared";
import { opportunitiesApi } from "../api/opportunities";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";
import { Input } from "../components/ui/Input";
import { OpportunityCard } from "../components/opportunities/OpportunityCard";
import { OpportunitySettingsModal } from "../components/opportunities/OpportunitySettingsModal";
import { compareOpportunities, tabOf, type OpportunityTab } from "../lib/opportunities";
import { relativeTime } from "../lib/relativeTime";
import { useTabParam } from "../lib/useTabParam";
import styles from "./OpportunitiesPage.module.css";

const TABS: { id: OpportunityTab; label: string }[] = [
  { id: "new", label: "To look at" },
  { id: "saved", label: "Saved" },
  { id: "applied", label: "Applied" },
  { id: "hidden", label: "Hidden" },
];

const TRIGGER_LABEL = {
  manual: "Search",
  schedule: "Scheduled search",
  recheck: "Recheck",
  rescore: "Re-score",
} as const;

const POLL_MS = 3000;

export function OpportunitiesPage() {
  const [data, setData] = useState<OpportunitiesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useTabParam<OpportunityTab>(TABS.map((t) => t.id), "new");
  const [showSettings, setShowSettings] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [addUrl, setAddUrl] = useState("");
  const [adding, setAdding] = useState(false);

  const load = useCallback(
    () =>
      opportunitiesApi
        .list()
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((e) => setError(e.message)),
    []
  );

  useEffect(() => {
    load();
  }, [load]);

  // Poll while a run is going, so results appear when it finishes.
  const running = data?.running ?? false;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [running, load]);

  const start = async (mode: "search" | "recheck" | "rescore") => {
    try {
      await opportunitiesApi.start(mode);
    } catch (e) {
      setError((e as Error).message);
    }
    load();
  };

  const setStatus = async (id: number, status: OpportunityStatus) => {
    // Move the card at once; the server answer replaces it.
    setData((d) => d && { ...d, opportunities: d.opportunities.map((o) => (o.id === id ? { ...o, status } : o)) });
    try {
      const updated = await opportunitiesApi.setStatus(id, status);
      setData((d) => d && { ...d, opportunities: d.opportunities.map((o) => (o.id === id ? updated : o)) });
    } catch (e) {
      setError((e as Error).message);
      load();
    }
  };

  const add = async () => {
    setAdding(true);
    try {
      await opportunitiesApi.add(addUrl.trim());
      setShowAdd(false);
      setAddUrl("");
      setTab("saved");
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAdding(false);
    }
  };

  const byTab = useMemo(() => {
    const groups: Record<OpportunityTab, NonNullable<typeof data>["opportunities"]> = {
      new: [],
      saved: [],
      applied: [],
      hidden: [],
    };
    for (const o of data?.opportunities ?? []) groups[tabOf(o)].push(o);
    for (const list of Object.values(groups)) list.sort(compareOpportunities);
    return groups;
  }, [data]);

  const lastRun = data?.lastRun ?? null;
  const status = data?.status;
  const canSearch = Boolean(status?.search);

  return (
    <div>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Opportunities</h1>
          <p className={styles.subtitle}>
            {running
              ? "Searching and checking listings…"
              : lastRun
                ? `${TRIGGER_LABEL[lastRun.trigger]} ${lastRun.state === "failed" ? "failed" : "ran"} ${relativeTime(lastRun.startedAt)}` +
                  (lastRun.state === "succeeded" && lastRun.trigger !== "rescore"
                    ? ` · ${lastRun.added} new, ${lastRun.open} open`
                    : "")
                : "No searches yet"}
            {lastRun && !running && (
              <button type="button" className={styles.linkButton} onClick={() => setShowLog((v) => !v)}>
                {showLog ? "hide log" : "log"}
              </button>
            )}
          </p>
        </div>
        <div className={styles.headerActions}>
          <Button variant="secondary" onClick={() => setShowSettings(true)}>Settings</Button>
          <Button variant="secondary" onClick={() => setShowAdd(true)}>Add listing</Button>
          <Button variant="secondary" onClick={() => start("recheck")} disabled={running}
            title="Check every listing on the page again, without searching">
            Recheck
          </Button>
          <Button onClick={() => start("search")} disabled={running || !canSearch}
            title={canSearch ? "Run every saved search now" : (status?.hint ?? undefined)}>
            {running ? "Running…" : "Search now"}
          </Button>
        </div>
      </div>

      {status?.hint && (
        <div className={styles.notice}>
          {status.hint}
          {status.search === null && " The dashboard still works for listings you add by hand."}
        </div>
      )}
      {lastRun?.state === "failed" && !running && <div className={styles.errorBox}>Last run failed: {lastRun.error}</div>}
      {error && <div className={styles.errorBox}>{error}</div>}

      {showLog && lastRun && (
        <pre className={styles.log}>{lastRun.log.length ? lastRun.log.join("\n") : "Nothing logged."}</pre>
      )}

      <div className={styles.tabs} role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`${styles.tab}${tab === t.id ? ` ${styles.tabActive}` : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            <span className={styles.count}>{byTab[t.id].length}</span>
          </button>
        ))}
      </div>

      {!data ? (
        <p className={styles.empty}>Loading…</p>
      ) : byTab[tab].length === 0 ? (
        <div className={styles.empty}>
          {tab === "new" && data.opportunities.length === 0 ? (
            <>
              <p>No listings yet.</p>
              <p>Open <b>Settings</b> to add searches (or import them from your swamp workflow), then <b>Search now</b>.</p>
            </>
          ) : (
            <p>Nothing here.</p>
          )}
        </div>
      ) : (
        <div className={styles.list}>
          {byTab[tab].map((o) => (
            <OpportunityCard key={o.id} opportunity={o} onStatus={(s) => setStatus(o.id, s)} />
          ))}
        </div>
      )}

      {showSettings && (
        <OpportunitySettingsModal onClose={() => setShowSettings(false)} onSaved={load} onRescore={() => start("rescore")} />
      )}

      {showAdd && (
        <Modal title="Add a listing" onClose={() => setShowAdd(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (addUrl.trim()) add();
            }}
          >
            <Input
              label="Job posting URL"
              type="url"
              required
              autoFocus
              placeholder="https://…"
              value={addUrl}
              onChange={(e) => setAddUrl(e.target.value)}
            />
            <p className={styles.addHelp}>It is checked now, saved, and scored when Claude is set up.</p>
            <div className={styles.addFooter}>
              <Button type="button" variant="secondary" onClick={() => setShowAdd(false)}>Cancel</Button>
              <Button type="submit" disabled={adding}>{adding ? "Checking…" : "Add"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
