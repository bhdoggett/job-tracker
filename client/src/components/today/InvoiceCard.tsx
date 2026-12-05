import { Link } from "react-router-dom";
import type { InvoiceWithProject } from "@job-tracker/shared";
import styles from "./InvoiceCard.module.css";

interface Props {
  drafts: InvoiceWithProject[];
  unpaid: InvoiceWithProject[];
  today: string;
}

const origin = { from: "/today", label: "Today" };

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

const money = (total: string) => `$${parseFloat(total).toFixed(2)}`;

/** Invoices that need the user: drafts to send and sent invoices awaiting payment. Hidden otherwise. */
export function InvoiceCard({ drafts, unpaid, today }: Props) {
  if (drafts.length === 0 && unpaid.length === 0) return null;

  return (
    <section className={styles.card} aria-label="Invoices">
      {drafts.map((inv) => (
        <div key={inv.id} className={`${styles.row} ${styles.draft}`}>
          <span>
            <strong>{inv.invoiceNumber}</strong> draft ready · {inv.projectName} · {money(inv.total)}
          </span>
          <Link className={styles.action} to={`/invoices/${inv.id}`} state={origin}>
            Review &amp; send
          </Link>
        </div>
      ))}
      {unpaid.map((inv) => {
        const days = daysBetween(inv.issuedDate, today);
        return (
          <div key={inv.id} className={styles.row}>
            <span>
              <strong>{inv.invoiceNumber}</strong> · {inv.projectName} · {money(inv.total)} · sent{" "}
              {days <= 0 ? "today" : `${days} ${days === 1 ? "day" : "days"} ago`}
            </span>
            <Link className={styles.link} to={`/invoices/${inv.id}`} state={origin}>
              Open
            </Link>
          </div>
        );
      })}
    </section>
  );
}
