import { useCallback, useEffect, useRef, useState } from "react";
import type { Project, TaskWithProject, TodayResponse } from "@job-tracker/shared";
import { todayApi } from "../api/today";
import { invoicesApi } from "../api/invoices";
import { projectsApi } from "../api/projects";
import { Button } from "../components/ui/Button";
import { TaskModal } from "../components/TaskModal";
import { InvoiceCard } from "../components/today/InvoiceCard";
import { PrCard } from "../components/today/PrCard";
import { DueTasks } from "../components/today/DueTasks";
import { WeekStrip } from "../components/today/WeekStrip";
import { LogTimePanel } from "../components/today/LogTimePanel";
import { localToday } from "../lib/localDate";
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
      // New week: today if it falls in this week, else that week's Friday.
      const isThisWeek = next.today >= next.weekStart && next.today <= addDays(next.weekStart, 6);
      setSelectedDate(isThisWeek ? next.today : addDays(next.weekStart, 4));
      shownWeek.current = next.weekStart;
    }
    setData(next);
  }, []);

  /** Drafts any invoices that are due, then loads the current week. */
  const loadFresh = useCallback(async () => {
    try {
      await invoicesApi.autoDraft();
    } catch (err) {
      console.error(err);
    }
    await load();
  }, [load]);

  useEffect(() => {
    loadFresh().catch(console.error);
    projectsApi.list("active").then(setProjects).catch(console.error);
  }, [loadFresh]);

  // A page left open past midnight (e.g. the desktop app) must move to the new day.
  // Check when the window regains focus or becomes visible, and once a minute.
  useEffect(() => {
    if (!data) return;
    const checkForNewDay = () => {
      if (document.visibilityState === "hidden" || localToday() === data.today) return;
      const viewingTodaysWeek = data.today >= data.weekStart && data.today <= addDays(data.weekStart, 6);
      if (viewingTodaysWeek) {
        // Jump to the current week and select the new today.
        shownWeek.current = null;
        loadFresh().catch(console.error);
      } else {
        // Catching up on a past week: stay there, just refresh "today".
        load(data.weekStart).catch(console.error);
      }
    };
    window.addEventListener("focus", checkForNewDay);
    document.addEventListener("visibilitychange", checkForNewDay);
    const timer = window.setInterval(checkForNewDay, 60_000);
    return () => {
      window.removeEventListener("focus", checkForNewDay);
      document.removeEventListener("visibilitychange", checkForNewDay);
      window.clearInterval(timer);
    };
  }, [data, load, loadFresh]);

  const refresh = () => {
    if (data) load(data.weekStart).catch(console.error);
  };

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
          <PrCard unlinkedPrs={data.unlinkedPrs} mergedOpenTasks={data.mergedOpenTasks} onChanged={refresh} />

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
        <TaskModal
          task={openTask}
          onClose={() => setOpenTask(null)}
          onSaved={refresh}
          onDeleted={refresh}
          meta={<span className={styles.muted}>{openTask.projectName ?? "Business"}</span>}
          actions={openTask.projectId !== null && <Button onClick={() => logTimeFor(openTask)}>Log time</Button>}
        />
      )}
    </div>
  );
}
