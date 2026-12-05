import { useId } from "react";
import styles from "./Input.module.css";

interface FieldProps {
  label: string;
  error?: string;
}

interface InputProps
  extends FieldProps,
    React.InputHTMLAttributes<HTMLInputElement> {}

interface SelectProps
  extends FieldProps,
    React.SelectHTMLAttributes<HTMLSelectElement> {
  children: React.ReactNode;
}

interface TextareaProps
  extends FieldProps,
    React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

export function Input({ label, error: _error, id, ...props }: InputProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={fieldId}>{label}</label>
      <input className={styles.input} id={fieldId} {...props} />
    </div>
  );
}

export function Select({
  label,
  error: _error,
  children,
  id,
  ...props
}: SelectProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className={styles.field}>
      {label && <label className={styles.label} htmlFor={fieldId}>{label}</label>}
      <select className={styles.select} id={fieldId} {...props}>
        {children}
      </select>
    </div>
  );
}

export function Textarea({ label, error: _error, id, ...props }: TextareaProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={fieldId}>{label}</label>
      <textarea className={styles.textarea} id={fieldId} {...props} />
    </div>
  );
}
