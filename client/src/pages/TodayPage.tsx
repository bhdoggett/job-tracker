import { useCallback, useEffect, useRef, useState } from "react";
import type { Project, TaskWithProject, TodayResponse } from "@job-tracker/shared";
import { todayApi } from "../api/today";
import { invoicesApi } from "../api/invoices";
import { projectsApi } from "../api/projects";
import { Modal } from "../components/ui/Modal";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { TaskAttribution } from "../components/TaskAttribution";
import { InvoiceCard } from "../components/today/InvoiceCard";
import { DueTasks } from "../components/today/DueTasks";
import { WeekStrip } from "../components/today/WeekStrip";
import { LogTimePanel } from "../components/today/LogTimePanel";
import styles from "./TodayPage.module.css";

function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

const HEADING_DATE = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

export function TodayPage() {
  const [data, setData] = useState<TodayResponse | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [openTask, setOpenTask] = useState<TaskWithProject | null>(null);
  const [prefill, setPrefill] = useState<{ projectId: number; task: TaskWithProject } | null>(null);

  const latestRequest = useRef(0);
  const shownWeek = useRef<string | null>(null);

  const load = useCallback(async (weekStart?: string) => {
    const request = ++latestRequest.current;
    const next = await todayApi.get(weekStart);
    // A newer load started while this one was in flight: drop this response.
    if (request !== latestRequest.current) return;
    if (shownWeek.current !== next.weekStart) {
      // New week: today if it is a weekday of this week, else that week's Friday.
      const friday = addDays(next.weekStart, 4);
      const isWeekdayThisWeek = next.today >= next.weekStart && next.today <= friday;
      setSelectedDate(isWeekdayThisWeek ? next.today : friday);
      shownWeek.current = next.weekStart;
    }
    setData(next);
  }, []);

  useEffect(() => {
    const init = async () => {
      try {
        await invoicesApi.autoDraft();
      } catch (err) {
        console.error(err);
      }
      load().catch(console.error);
    };
    init();
    projectsApi.list("active").then(setProjects).catch(console.error);
  }, [load]);

  const logTimeFor = (task: TaskWithProject) => {
    if (task.projectId === null) return;
    setPrefill({ projectId: task.projectId, task });
    setOpenTask(null);
  };

  return (
    <div>
      <div className={styles.header}>
        <h1 className={styles.title}>Today</h1>
        {data && <span className={styles.date}>{HEADING_DATE.format(new Date(`${data.today}T00:00:00Z`))}</span>}
      </div>

      {data && (
        <div className={styles.body}>
          <InvoiceCard drafts={data.invoices.drafts} unpaid={data.invoices.unpaid} today={data.today} />

          <div className={styles.columns}>
            <section className={styles.panel} aria-labelledby="today-due">
              <h2 id="today-due" className={styles.panelTitle}>Due</h2>
              <DueTasks due={data.due} undated={data.undated} today={data.today} onOpen={setOpenTask} />
            </section>

            <section className={styles.panel} aria-labelledby="today-log">
              <h2 id="today-log" className={styles.panelTitle}>Log time</h2>
              <WeekStrip
                days={data.week}
                today={data.today}
                selected={selectedDate ?? data.today}
                onSelect={setSelectedDate}
                onPrevWeek={() => load(addDays(data.weekStart, -7)).catch(console.error)}
                onNextWeek={() => load(addDays(data.weekStart, 7)).catch(console.error)}
              />
              <LogTimePanel
                projects={projects}
                defaultProjectId={data.lastProjectId}
                date={selectedDate ?? data.today}
                prefill={prefill}
                onLogged={() => load(data.weekStart).catch(console.error)}
              />
            </section>
          </div>
        </div>
      )}

      {openTask && (
        <Modal title={openTask.title} onClose={() => setOpenTask(null)}>
          <div className={styles.taskMeta}>
            <Badge value={openTask.status} />
            <span className={styles.muted}>{openTask.projectName ?? "Business"}</span>
            {openTask.dueDate && <span className={styles.muted}>Due {openTask.dueDate}</span>}
            <TaskAttribution task={openTask} />
          </div>
          {openTask.description && <p className={styles.description}>{openTask.description}</p>}
          {openTask.projectId !== null && (
            <div className={styles.taskActions}>
              <Button onClick={() => logTimeFor(openTask)}>Log time</Button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
