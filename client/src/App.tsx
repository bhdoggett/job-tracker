import { Routes, Route, Navigate, useSearchParams } from "react-router-dom";
import { Layout } from "./components/layout/Layout";
import { TodayPage } from "./pages/TodayPage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { ProjectDetailPage } from "./pages/ProjectDetailPage";
import { TasksPage } from "./pages/TasksPage";
import { TimesheetsPage } from "./pages/TimesheetsPage";
import { InvoicesPage } from "./pages/InvoicesPage";
import { InvoiceDetailPage } from "./pages/InvoiceDetailPage";
import { ProfilePage } from "./pages/ProfilePage";
import { ProgressPage } from "./pages/ProgressPage";
import { BusinessPage } from "./pages/BusinessPage";
import { OpportunitiesPage } from "./pages/OpportunitiesPage";

/** Old /reports?tab=X links point at what are now top-level pages. */
function ReportsRedirect() {
  const [params] = useSearchParams();
  const target: Record<string, string> = {
    tasks: "/tasks",
    timesheets: "/time",
    invoices: "/invoices",
    expenses: "/business?tab=expenses",
  };
  return <Navigate to={target[params.get("tab") ?? ""] ?? "/tasks"} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/today" replace />} />
        <Route path="today" element={<TodayPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="projects/:id" element={<ProjectDetailPage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="time" element={<TimesheetsPage />} />
        <Route path="invoices" element={<InvoicesPage />} />
        <Route path="invoices/:id" element={<InvoiceDetailPage />} />
        <Route path="business" element={<BusinessPage />} />
        <Route path="opportunities" element={<OpportunitiesPage />} />
        <Route path="progress" element={<ProgressPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="reports" element={<ReportsRedirect />} />
        <Route path="time-entries" element={<Navigate to="/time" replace />} />
        {/* An unmatched path would otherwise render an empty <main>, which is
            indistinguishable from a crash. Send it somewhere real instead. */}
        <Route path="*" element={<Navigate to="/today" replace />} />
      </Route>
    </Routes>
  );
}
