import { useEffect, useMemo, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import type { HostRepo } from "@job-tracker/shared";
import { integrationsApi } from "../api/integrations";
import { HOST_LABELS } from "../lib/hostLabel";
import styles from "./HostRepoPicker.module.css";

const label = (r: HostRepo) => `${r.repo} · ${HOST_LABELS[r.host]}`;

interface Props {
  onPick: (repo: HostRepo) => void;
  /** Repos already linked, left out of the list. */
  exclude?: string[];
}

/** Dropdown of repos from the connected GitHub and Bitbucket accounts; type to filter. */
export function HostRepoPicker({ onPick, exclude = [] }: Props) {
  const [all, setAll] = useState<HostRepo[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let stale = false;
    integrationsApi
      .repos("")
      .then((repos) => !stale && setAll(repos))
      .catch(() => !stale && setFailed(true));
    return () => {
      stale = true;
    };
  }, []);

  const items = useMemo(() => (all ?? []).filter((r) => !exclude.includes(r.repo)), [all, exclude]);

  const emptyText = failed
    ? "Couldn't load your repos. Check Integrations on Profile."
    : all === null
      ? "Loading your repos…"
      : query.trim()
        ? "No matching repos"
        : "No more repos to add";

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
      <div className={styles.control}>
        <Combobox.Input
          className={styles.input}
          aria-label="Search your repos"
          placeholder="Pick a repo from GitHub or Bitbucket…"
        />
        <Combobox.Trigger className={styles.trigger} aria-label="Show your repos">
          ▾
        </Combobox.Trigger>
      </div>
      <Combobox.Portal>
        <Combobox.Positioner className={styles.positioner} sideOffset={4}>
          <Combobox.Popup className={styles.popup}>
            <Combobox.Empty>
              <div className={styles.empty}>{emptyText}</div>
            </Combobox.Empty>
            <Combobox.List>
              {(repo: HostRepo) => (
                <Combobox.Item key={`${repo.host}:${repo.repo}`} value={repo} className={styles.item}>
                  <span>{repo.repo}</span>{" "}
                  <span className={styles.host}>· {HOST_LABELS[repo.host]}</span>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
