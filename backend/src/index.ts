import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { env } from "./lib/env";
import { db } from "./db/client";
import { runMigrations } from "./lib/migrate";
import { backfillRepoHosts } from "./lib/repo-hosts";
import { getHostClients } from "./lib/hosts/index";
import { autoLinkTasks, startSyncScheduler, syncPullRequests } from "./lib/pr-sync";
import { failOrphanedRuns } from "./lib/opportunities/run";
import { startOpportunityScheduler } from "./lib/opportunities/index";
import { ensureMonthlyReports } from "./lib/progress-report/schedule";
import { getThemesClient } from "./lib/progress-report/themes";

await runMigrations(db);
backfillRepoHosts(db)
  .then((n) => n > 0 && console.log(`Filled the host of ${n} linked repo(s) from their folders`))
  .catch((err) => console.error("Repo host backfill failed:", err))
  .finally(() => {
    // Sync PRs from GitHub / Bitbucket now and every 10 minutes, then auto-link tasks and
    // build last month's progress reports for opted-in projects (once each; catches up after downtime).
    startSyncScheduler(async () => {
      const synced = await syncPullRequests(db, getHostClients());
      await autoLinkTasks(db);
      await ensureMonthlyReports(db, {
        clients: getHostClients(),
        themesClient: getThemesClient(env.ANTHROPIC_API_KEY),
        failedHosts: new Set(synced.filter((r) => !r.ok).map((r) => r.host)),
      });
    });
  });

// A run cut off by the last shutdown would otherwise show as running forever.
await failOrphanedRuns(db);
startOpportunityScheduler(db);

const app = createApp();

serve({ fetch: app.fetch, port: env.PORT }, () => {
  console.log(`Backend running on http://localhost:${env.PORT}`);
});
