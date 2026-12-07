import { useEffect, useState } from "react";
import type { IntegrationStatus } from "@job-tracker/shared";
import { integrationsApi } from "../api/integrations";
import { HOST_LABELS } from "../lib/hostLabel";
import { relativeTime } from "../lib/relativeTime";
import { Button } from "./ui/Button";
import styles from "./IntegrationsSection.module.css";

/** GitHub and Bitbucket connection state, last PR sync, and a Refresh button. Never shows tokens. */
export function IntegrationsSection() {
  const [rows, setRows] = useState<IntegrationStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const load = async () => {
    try {
      setRows(await integrationsApi.status());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load integrations");
    }
  };

  useEffect(() => {
    load();
  }, []);

  const refresh = async () => {
    setSyncing(true);
    try {
      await integrationsApi.sync();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      await load();
      setSyncing(false);
    }
  };

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Integrations</h2>
      <p className={styles.blurb}>
        Your pull requests in linked repos sync every 10 minutes, so none goes without a task.
      </p>
      <ul className={styles.list}>
        {(rows ?? []).map((row) => (
          <li key={row.host} className={styles.row}>
            <span className={styles.host}>{HOST_LABELS[row.host]}</span>
            <span className={row.connected ? styles.connected : styles.disconnected}>
              {row.connected ? `Connected as ${row.account}` : "Not connected"}
            </span>
            {row.lastSyncAt && <span className={styles.meta}>Last synced {relativeTime(row.lastSyncAt)}</span>}
            {!row.connected && row.hint && <span className={styles.hint}>{row.hint}</span>}
            {row.lastError && <span className={styles.error}>{row.lastError}</span>}
          </li>
        ))}
      </ul>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <Button type="button" size="sm" variant="secondary" onClick={refresh} disabled={syncing}>
        {syncing ? "Refreshing…" : "Refresh"}
      </Button>
    </section>
  );
}
