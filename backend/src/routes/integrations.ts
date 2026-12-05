import { Hono } from "hono";
import type { HostRepo } from "@job-tracker/shared";
import { db } from "../db/client";
import { projects } from "../db/schema/index";
import { getHostClients } from "../lib/hosts/index";
import { autoLinkTasks, getIntegrationStatus, syncPullRequests } from "../lib/pr-sync";

export const integrationsRouter = new Hono();

/** Connection state per host. Never includes token values. */
integrationsRouter.get("/status", (c) => c.json(getIntegrationStatus()));

/** Runs a PR sync and auto-link now (the Refresh button). */
integrationsRouter.post("/sync", async (c) => {
  const results = await syncPullRequests(db, getHostClients());
  await autoLinkTasks(db);
  return c.json(results);
});

const REPO_CACHE_MS = 10 * 60_000;
let repoCache: { at: number; repos: HostRepo[] } | null = null;

/** Repos from the connected accounts, for the project Repos picker. */
integrationsRouter.get("/repos", async (c) => {
  if (!repoCache || Date.now() - repoCache.at > REPO_CACHE_MS) {
    const linkedBitbucketOwners = new Set<string>();
    for (const p of await db.select().from(projects)) {
      for (const [repo, host] of Object.entries(p.repoHosts)) {
        if (host === "bitbucket") linkedBitbucketOwners.add(repo.split("/")[0]);
      }
    }
    const lists = await Promise.all(
      Object.values(getHostClients()).map((client) =>
        client!.listRepos([...linkedBitbucketOwners]).catch(() => [] as HostRepo[])
      )
    );
    repoCache = { at: Date.now(), repos: lists.flat().sort((a, b) => a.repo.localeCompare(b.repo)) };
  }
  const q = (c.req.query("q") ?? "").trim().toLowerCase();
  return c.json(q ? repoCache.repos.filter((r) => r.repo.includes(q)) : repoCache.repos);
});
