import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Project, Task } from "@job-tracker/shared";
import { tasksApi } from "../api/tasks";
import { projectsApi } from "../api/projects";
import { TasksTable } from "../components/TasksTable";
import { TaskModal } from "../components/TaskModal";
import { Button } from "../components/ui/Button";
import styles from "./TasksPage.module.css";

export function TasksPage({ embedded }: { embedded?: boolean } = {}) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [taskModal, setTaskModal] = useState<{ task: Task | null } | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    tasksApi.list().then(setTasks).catch(console.error);
    projectsApi.list().then(setProjects).catch(console.error);
  }, []);

  const getProjectName = (projectId: number) =>
    projects.find((p) => p.id === projectId)?.name ?? `#${projectId}`;

  const handleDelete = async (task: Task) => {
    if (!confirm(`Delete "${task.title}"?`)) return;
    await tasksApi.delete(task.id);
    setTasks((prev) => prev.filter((t) => t.id !== task.id));
  };

  const handleSaved = (saved: Task) =>
    setTasks((prev) => (prev.some((t) => t.id === saved.id) ? prev.map((t) => (t.id === saved.id ? saved : t)) : [...prev, saved]));

  return (
    <div>
      {!embedded && (
        <div className={styles.header}>
          <h1 className={styles.title}>Tasks</h1>
          <Button onClick={() => setTaskModal({ task: null })}>Add Task</Button>
        </div>
      )}

      <TasksTable
        tasks={tasks}
        showProject
        getProjectName={getProjectName}
        onRowClick={(t) => setTaskModal({ task: t })}
        onDelete={handleDelete}
      />

      {taskModal && (
        <TaskModal
          task={taskModal.task}
          projects={projects}
          onClose={() => setTaskModal(null)}
          onSaved={handleSaved}
          onDeleted={(t) => setTasks((prev) => prev.filter((x) => x.id !== t.id))}
          meta={taskModal.task?.projectId != null && (
            <button
              className={styles.projectLink}
              onClick={() => navigate(`/projects/${taskModal.task?.projectId}`)}
            >
              {getProjectName(taskModal.task.projectId)}
            </button>
          )}
        />
      )}
    </div>
  );
}
