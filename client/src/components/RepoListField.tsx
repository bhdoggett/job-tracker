import { useState } from "react";
import { hostFromRemote, normalizeRepo, type GitHost } from "@job-tracker/shared";
import { agentApi } from "../api/agent";
import { HOST_LABELS } from "../lib/hostLabel";
import { Button } from "./ui/Button";
import { HostRepoPicker } from "./HostRepoPicker";
import styles from "./RepoListField.module.css";

export interface RepoLinks {
  repos: string[];
  repoPaths: Record<string, string>;
  /** Which host each repo lives on; PR sync skips repos with none. */
  repoHosts: Record<string, GitHost>;
}

interface Props {
  /** The project being edited, so its own existing links don't count as conflicts. Leave out for a new project. */
  projectId?: number;
  value: RepoLinks;
  onChange: (value: RepoLinks) => void;
}

/**
 * Repos linked to a project, so agents working in them can add tasks here.
 * Add from the connected GitHub/Bitbucket accounts, by picking a local folder (its origin
 * remote is read) or by pasting a URL.
 * The folder dialog comes from Electron when available, otherwise from the local backend.
 */
export function RepoListField({ projectId, value, onChange }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [urlOpen, setUrlOpen] = useState(false);
  const [url, setUrl] = useState("");

  const add = async (repo: string, path?: string, host?: GitHost | null): Promise<boolean> => {
    if (value.repos.includes(repo)) {
      setError(`${repo} is already in the list`);
      return false;
    }
    const others = (await agentApi.linkedProjects(repo)).filter((p) => p.id !== projectId);
    if (others.length > 0) {
      setError(`Already linked to ${others.map((p) => p.name).join(", ")}`);
      return false;
    }
    onChange({
      repos: [...value.repos, repo],
      repoPaths: path ? { ...value.repoPaths, [repo]: path } : value.repoPaths,
      repoHosts: host ? { ...value.repoHosts, [repo]: host } : value.repoHosts,
    });
    return true;
  };

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const handlePickFolder = () =>
    run(async () => {
      const path = window.jobz
        ? await window.jobz.pickFolder()
        : (await agentApi.pickFolder()).path;
      if (!path) return;
      const resolved = await agentApi.resolveFolder(path);
      await add(resolved.repo, resolved.path, resolved.host);
    });

  const handleAddUrl = () =>
    run(async () => {
      const repo = normalizeRepo(url);
      if (!repo) {
        setError('Enter "owner/name" or a GitHub or Bitbucket URL');
        return;
      }
      if (await add(repo, undefined, hostFromRemote(url))) {
        setUrl("");
        setUrlOpen(false);
      }
    });

  const remove = (repo: string) => {
    const { [repo]: _removed, ...repoPaths } = value.repoPaths;
    const { [repo]: _host, ...repoHosts } = value.repoHosts;
    onChange({ repos: value.repos.filter((r) => r !== repo), repoPaths, repoHosts });
  };

  return (
    <div className={styles.field}>
      <span className={styles.label}>Repos</span>
      <p className={styles.hint}>Agents working in these repos can add tasks to this project.</p>

      {value.repos.length > 0 && (
        <ul className={styles.list}>
          {value.repos.map((repo) => (
            <li key={repo} className={styles.item}>
              <span className={styles.repo}>{repo}</span>
              {value.repoHosts[repo] ? (
                <span className={styles.host}>{HOST_LABELS[value.repoHosts[repo]]}</span>
              ) : (
                <span className={styles.hostUnknown} title="PRs aren't synced for this repo. Re-add it from your accounts or by URL.">
                  host unknown
                </span>
              )}
              {value.repoPaths[repo] && <span className={styles.path}>{value.repoPaths[repo]}</span>}
              <button
                type="button"
                className={styles.remove}
                onClick={() => remove(repo)}
                aria-label={`Remove ${repo}`}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      {urlOpen && (
        <div className={styles.urlRow}>
          <input
            className={styles.urlInput}
            aria-label="Repo URL"
            placeholder="https://github.com/owner/name, a Bitbucket URL, or owner/name"
            value={url}
            autoFocus
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault(); // don't submit the surrounding project form
                handleAddUrl();
              } else if (e.key === "Escape") {
                setUrlOpen(false);
              }
            }}
          />
          <Button type="button" size="sm" onClick={handleAddUrl} disabled={busy}>
            Add
          </Button>
        </div>
      )}

      <div className={styles.fromAccounts}>
        <span className={styles.subLabel}>From your accounts</span>
        <HostRepoPicker exclude={value.repos} onPick={(r) => run(async () => void (await add(r.repo, undefined, r.host)))} />
      </div>

      <div className={styles.actions}>
        <Button type="button" size="sm" variant="secondary" onClick={handlePickFolder} disabled={busy}>
          Add folder…
        </Button>
        {!urlOpen && (
          <Button type="button" size="sm" variant="secondary" onClick={() => { setError(null); setUrlOpen(true); }}>
            Add by URL
          </Button>
        )}
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
