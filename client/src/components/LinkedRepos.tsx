import { useState } from "react";
import styles from "./LinkedRepos.module.css";

interface Props {
  repos: string[];
}

/** Compact, expandable list of a project's linked repos for the project header. */
export function LinkedRepos({ repos }: Props) {
  const [open, setOpen] = useState(false);
  if (repos.length === 0) return null;

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? "▾" : "▸"} {repos.length} {repos.length === 1 ? "repo" : "repos"} linked
      </button>
      {open && (
        <ul className={styles.list}>
          {repos.map((repo) => (
            <li key={repo} className={styles.repo}>
              {repo}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
