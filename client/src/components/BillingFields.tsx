import type { RateType } from "@job-tracker/shared";
import { Input, Select } from "./ui/Input";
import styles from "./BillingFields.module.css";

export interface BillingValues {
  hasClient: boolean;
  clientName: string;
  rateType: RateType;
  rate: string;
  autoInvoiceEnabled: boolean;
  autoInvoiceFrequencyDays: string;
}

interface BillingFieldsProps {
  value: BillingValues;
  onChange: (next: BillingValues) => void;
}

/**
 * Client, rate and auto-invoice fields for the project forms. Unchecking
 * "Billed to a client" hides them all: the project then has no client or rate.
 */
export function BillingFields({ value, onChange }: BillingFieldsProps) {
  const set = <K extends keyof BillingValues>(key: K, v: BillingValues[K]) =>
    onChange({ ...value, [key]: v });

  return (
    <>
      <label className={styles.checkboxField}>
        <input
          type="checkbox"
          checked={value.hasClient}
          onChange={(e) => set("hasClient", e.target.checked)}
        />
        Billed to a client
      </label>
      {value.hasClient && (
        <>
          <Input
            label="Client Name"
            value={value.clientName}
            onChange={(e) => set("clientName", e.target.value)}
            required
          />
          <Select
            label="Rate Type"
            value={value.rateType}
            onChange={(e) => set("rateType", e.target.value as RateType)}
          >
            <option value="hourly">Hourly</option>
            <option value="fixed">Fixed</option>
          </Select>
          <Input
            label="Rate ($)"
            type="number"
            step="0.01"
            value={value.rate}
            onChange={(e) => set("rate", e.target.value)}
            required
          />
          <label className={styles.checkboxField}>
            <input
              type="checkbox"
              checked={value.autoInvoiceEnabled}
              onChange={(e) => set("autoInvoiceEnabled", e.target.checked)}
            />
            Auto-draft invoices
          </label>
          {value.autoInvoiceEnabled && (
            <Input
              label="Invoice every N days"
              type="number"
              min="1"
              value={value.autoInvoiceFrequencyDays}
              onChange={(e) => set("autoInvoiceFrequencyDays", e.target.value)}
              required
            />
          )}
        </>
      )}
    </>
  );
}
