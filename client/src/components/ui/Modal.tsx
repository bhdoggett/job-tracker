import { useEffect, useId } from "react";
import styles from "./Modal.module.css";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  headerSlot?: React.ReactNode;
  /** "medium" for long text such as task titles; "wide" for forms with inputs side by side. */
  size?: "default" | "medium" | "wide";
}

export function Modal({ title, onClose, children, headerSlot, size = "default" }: ModalProps) {
  const titleId = useId();
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={size === "default" ? styles.modal : `${styles.modal} ${styles[size]}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.header}>
          <h2 id={titleId} className={styles.title}>{title}</h2>
          {headerSlot && <div className={styles.headerSlot}>{headerSlot}</div>}
          <button className={styles.close} onClick={onClose}>
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
