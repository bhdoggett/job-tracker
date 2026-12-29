import { useState } from "react";
import type { Project } from "@job-tracker/shared";
import { projectsApi } from "../api/projects";
import { RepoListField, type RepoLinks } from "./RepoListField";
import { BillingFields, type BillingValues } from "./BillingFields";
import { Button } from "./ui/Button";
import { Modal } from "./ui/Modal";
import { Input, Select, Textarea } from "./ui/Input";
import styles from "./ProjectEditorModal.module.css";

interface Props {
  /** The project to edit. Leave out to create a new one. */
  project?: Project;
  onClose: () => void;
  onSaved: (project: Project) => void;
  /** Shown as a Delete button when editing. */
  onDelete?: () => void;
  /** An error from deleting, shown above the buttons. */
  deleteError?: string | null;
}

type FormValues = BillingValues & {
  name: string;
  description: string;
  status: Project["status"];
  startDate: string;
};

function todayDateString() {
  return new Date().toISOString().slice(0, 10);
}

function initialForm(p?: Project): FormValues {
  if (!p) {
    return {
      name: "",
      description: "",
      status: "active",
      startDate: todayDateString(),
      hasClient: true,
      clientName: "",
      rateType: "hourly",
      rate: "",
      autoInvoiceEnabled: false,
      autoInvoiceFrequencyDays: "14",
    };
  }
  return {
    name: p.name,
    description: p.description ?? "",
    status: p.status,
    startDate: p.startDate,
    hasClient: p.hasClient,
    clientName: p.clientName,
    rateType: p.rateType,
    rate: p.hasClient ? p.rate : "",
    autoInvoiceEnabled: p.autoInvoiceEnabled,
    autoInvoiceFrequencyDays: String(p.autoInvoiceFrequencyDays),
  };
}

/** Create or edit a project: details, linked repos and billing, all in one form. */
export function ProjectEditorModal({ project, onClose, onSaved, onDelete, deleteError }: Props) {
  const isNew = !project;
  const [form, setForm] = useState(() => initialForm(project));
  const [repoLinks, setRepoLinks] = useState<RepoLinks>(() => ({
    repos: project?.repos ?? [],
    repoPaths: project?.repoPaths ?? {},
    repoHosts: project?.repoHosts ?? {},
  }));
  const [progressReport, setProgressReport] = useState(project?.progressReport ?? false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSaving(true);
    const data = {
      ...form,
      autoInvoiceFrequencyDays: parseInt(form.autoInvoiceFrequencyDays || "14", 10),
      repos: repoLinks.repos,
      repoPaths: repoLinks.repoPaths,
      repoHosts: repoLinks.repoHosts,
      progressReport,
    };
    try {
      const saved = project ? await projectsApi.update(project.id, data) : await projectsApi.create(data);
      onSaved(saved);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save project");
    } finally {
      setSaving(false);
    }
  };

  const error = saveError ?? deleteError;

  return (
    <Modal title={isNew ? "New Project" : "Edit Project"} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <Input
          label="Project Name"
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          required
        />
        <Textarea
          label="Description"
          value={form.description}
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
        />
        <RepoListField projectId={project?.id} value={repoLinks} onChange={setRepoLinks} />
        <Select
          label="Status"
          value={form.status}
          onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as Project["status"] }))}
        >
          <option value="active">Active</option>
          <option value="completed">Completed</option>
          <option value="archived">Archived</option>
        </Select>
        <Input
          label="Start Date"
          type="date"
          value={form.startDate}
          onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
          required
        />
        <BillingFields value={form} onChange={(billing) => setForm((f) => ({ ...f, ...billing }))} />
        <label className={styles.checkboxField}>
          <input type="checkbox" checked={progressReport} onChange={(e) => setProgressReport(e.target.checked)} />
          Monthly progress report (uses the Claude API)
        </label>
        {error && <p className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <Button type="submit" disabled={saving}>
            {isNew ? "Create Project" : "Save Changes"}
          </Button>
          {onDelete && (
            <Button type="button" onClick={onDelete}>
              Delete Project
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
