import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { env } from "./lib/env";
import { db } from "./db/client";
import { runMigrations } from "./lib/migrate";
import { backfillRepoHosts } from "./lib/repo-hosts";

await runMigrations(db);
backfillRepoHosts(db)
  .then((n) => n > 0 && console.log(`Filled the host of ${n} linked repo(s) from their folders`))
  .catch((err) => console.error("Repo host backfill failed:", err));

const app = createApp();

serve({ fetch: app.fetch, port: env.PORT }, () => {
  console.log(`Backend running on http://localhost:${env.PORT}`);
});
