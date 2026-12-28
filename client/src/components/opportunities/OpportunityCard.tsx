import { useState } from "react";
import type { Opportunity, OpportunityStatus } from "@job-tracker/shared";
import { Button } from "../ui/Button";
import { relativeTime } from "../../lib/relativeTime";
import { ANSWER_LABELS, NEGATIVE_ANSWERS, hiddenReason, isFresh, scorePercent } from "../../lib/opportunities";
import styles from "./OpportunityCard.module.css";

interface Props {
  opportunity: Opportunity;
  onStatus: (status: OpportunityStatus) => void;
}

const VERDICT_LABEL = { open: "Open", unverified: "Unconfirmed", closed: "Closed" } as const;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function OpportunityCard({ opportunity: o, onStatus }: Props) {
  const [open, setOpen] = useState(false);
  const pct = scorePercent(o.score);
  const hidden = hiddenReason(o);

  return (
    <article className={styles.card}>
      <div className={styles.score} data-level={pct === null ? "none" : pct >= 65 ? "high" : pct >= 45 ? "mid" : "low"}>
        {pct === null ? "—" : pct}
        <span className={styles.scoreLabel}>{pct === null ? "unscored" : "fit"}</span>
      </div>

      <div className={styles.body}>
        <div className={styles.titleRow}>
          <a className={styles.title} href={o.url} target="_blank" rel="noreferrer">
            {o.title}
          </a>
          {isFresh(o) && o.status === "new" && !hidden && <span className={styles.fresh}>new</span>}
        </div>
        <div className={styles.meta}>
          {o.employer && <span>{o.employer}</span>}
          <span>{hostOf(o.url)}</span>
          <span className={styles[`verdict_${o.verdict}`]} title={o.verdictReason}>
            {VERDICT_LABEL[o.verdict]}
            {o.verdict !== "closed" && o.verdictReason.startsWith("posted") ? ` · ${o.verdictReason}` : ""}
          </span>
          <span title={new Date(o.firstSeenAt).toLocaleString()}>found {relativeTime(o.firstSeenAt)}</span>
        </div>

        {o.summary && <p className={styles.summary}>{o.summary}</p>}
        {hidden && o.status !== "dismissed" && <p className={styles.hidden}>Hidden: {hidden}</p>}

        <div className={styles.chips}>
          {o.fitReasons.map((r) => (
            <span key={r} className={styles.chip}>{r}</span>
          ))}
          {o.sources.map((s) => (
            <span key={s} className={`${styles.chip} ${styles.source}`}>{s}</span>
          ))}
        </div>

        {open && (
          <div className={styles.details}>
            {o.answers && (
              <dl className={styles.answers}>
                {Object.entries(ANSWER_LABELS).map(([id, label]) => {
                  const v = o.answers?.[id];
                  if (v === undefined) return null;
                  const bad = NEGATIVE_ANSWERS.has(id);
                  return (
                    <div key={id} className={styles.answer}>
                      <dt>{label}</dt>
                      <dd>
                        <progress
                          className={bad ? styles.barBad : styles.bar}
                          value={Math.round(v * 100)}
                          max={100}
                          aria-label={`${label}: ${Math.round(v * 100)}%`}
                        />
                        <span className={styles.answerValue}>{Math.round(v * 100)}%</span>
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}
            <p className={styles.excerpt}>{o.excerpt.slice(0, 900) || "No page text could be read."}</p>
            {o.duplicates.length > 0 && (
              <p className={styles.dupes}>
                Also posted at:{" "}
                {o.duplicates.map((d, i) => (
                  <span key={d}>
                    {i > 0 && ", "}
                    <a href={d} target="_blank" rel="noreferrer">{hostOf(d)}</a>
                  </span>
                ))}
              </p>
            )}
            <p className={styles.checked}>
              Last checked {relativeTime(o.lastCheckedAt)}: {o.verdictReason}
            </p>
          </div>
        )}
      </div>

      <div className={styles.actions}>
        {o.status !== "saved" && o.status !== "applied" && (
          <Button size="sm" onClick={() => onStatus("saved")}>Save</Button>
        )}
        {o.status !== "applied" && (
          <Button size="sm" variant="secondary" onClick={() => onStatus("applied")}>Applied</Button>
        )}
        {o.status === "dismissed" || o.status === "applied" || o.status === "saved" ? (
          <Button size="sm" variant="secondary" onClick={() => onStatus("new")}>
            {o.status === "dismissed" ? "Restore" : "Undo"}
          </Button>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => onStatus("dismissed")}>Dismiss</Button>
        )}
        <button type="button" className={styles.more} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? "Less" : "Details"}
        </button>
      </div>
    </article>
  );
}
