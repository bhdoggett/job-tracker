import { useEffect, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import type { HostRepo } from "@job-tracker/shared";
import { integrationsApi } from "../api/integrations";
import { HOST_LABELS } from "../lib/hostLabel";
import styles from "./HostRepoPicker.module.css";

const DEBOUNCE_MS = 250;

const label = (r: HostRepo) => `${r.repo} · ${HOST_LABELS[r.host]}`;

/** Search repos from the connected GitHub and Bitbucket accounts. */
export function HostRepoPicker({ onPick }: { onPick: (repo: HostRepo) => void }) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<HostRepo[]>([]);
  const [loadedFor, setLoadedFor] = useState("");

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setItems([]);
      return;
    }
    let stale = false;
    const timer = setTimeout(() => {
      integrationsApi
        .repos(q)
        .then((repos) => !stale && (setItems(repos), setLoadedFor(q)))
        .catch(() => !stale && (setItems([]), setLoadedFor(q)));
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <Combobox.Root
      items={items}
      value={null}
      onValueChange={(repo: HostRepo | null) => {
        if (!repo) return;
        onPick(repo);
        setQuery("");
      }}
      inputValue={query}
      onInputValueChange={setQuery}
      itemToStringLabel={label}
      isItemEqualToValue={(a: HostRepo, b: HostRepo) => a.host === b.host && a.repo === b.repo}
    >
      <Combobox.Input className={styles.input} aria-label="Search your repos" placeholder="Search your repos…" />
      <Combobox.Portal>
        <Combobox.Positioner className={styles.positioner} sideOffset={4}>
          <Combobox.Popup className={styles.popup}>
            <Combobox.Empty>
              <div className={styles.empty}>{!query.trim() ? "" : loadedFor === query.trim() ? "No matching repos" : "Searching…"}</div>
            </Combobox.Empty>
            <Combobox.List>
              {(repo: HostRepo) => (
                <Combobox.Item key={`${repo.host}:${repo.repo}`} value={repo} className={styles.item}>
                  {label(repo)}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
