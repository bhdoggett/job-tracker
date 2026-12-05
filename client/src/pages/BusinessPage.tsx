import { useEffect, useState } from "react";
import type { Task } from "@job-tracker/shared";
import { tasksApi } from "../api/tasks";
import { Button } from "../components/ui/Button";
import { TaskModal } from "../components/TaskModal";
import { Badge } from "../components/ui/Badge";
import { DocsList } from "../components/DocsList";
import { ExpensesPage } from "./ExpensesPage";
import { useTabParam } from "../lib/useTabParam";
import styles from "./BusinessPage.module.css";

type Tab = "overview" | "expenses";
const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "expenses", label: "Expenses" },
];

export function BusinessPage() {
  const [tab, setTab] = useTabParam<Tab>(["overview", "expenses"], "overview");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskModal, setTaskModal] = useState<{ task: Task | null } | null>(null);

  useEffect(() => {
    tasksApi.list({ business: true }).then(setTasks).catch(console.error);
  }, []);

  const openNew = () => setTaskModal({ task: null });
  const openEdit = (t: Task) => setTaskModal({ task: t });

  const handleSaved = (saved: Task) =>
    setTasks((prev) => (prev.some((t) => t.id === saved.id) ? prev.map((t) => (t.id === saved.id ? saved : t)) : [...prev, saved]));

  const handleDelete = async (id: number) => {
    await tasksApi.delete(id);
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  return (
    <div>
      <div className={styles.header}>
        <h1 className={styles.title}>Business</h1>
        <div className={styles.tabs}>
          {TABS.map((t) => (
            <button
              key={t.key}
              className={`${styles.tab}${tab === t.key ? ` ${styles.tabActive}` : ""}`}
              aria-current={tab === t.key ? "page" : undefined}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "expenses" && <ExpensesPage embedded />}
      {tab === "overview" && (<>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Tasks</h2>
          <Button size="sm" onClick={openNew}>Add Task</Button>
        </div>
        {tasks.map((t) => (
          <div key={t.id} className={`${styles.card} ${styles.cardClickable}`} onClick={() => openEdit(t)}>
            <span>{t.title}</span>
            <div className={styles.cardMeta}>
              {t.dueDate && <span className={styles.dueDate}>Due {t.dueDate}</span>}
              <Badge value={t.status} />
              <button
                className={styles.deleteBtn}
                onClick={(e) => { e.stopPropagation(); handleDelete(t.id); }}
              >✕</button>
            </div>
          </div>
        ))}
        {tasks.length === 0 && <p className={styles.empty}>No tasks yet.</p>}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Docs</h2>
        </div>
        <DocsList business />
      </section>
      </>)}

      {taskModal && (
        <TaskModal
          task={taskModal.task}
          projectId={null}
          onClose={() => setTaskModal(null)}
          onSaved={handleSaved}
          onDeleted={(t) => setTasks((prev) => prev.filter((x) => x.id !== t.id))}
        />
      )}
    </div>
  );
}
