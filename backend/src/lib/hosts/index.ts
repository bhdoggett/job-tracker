import type { GitHost } from "@job-tracker/shared";
import { env } from "../env";
import { createBitbucketClient } from "./bitbucket";
import { createGithubClient } from "./github";
import type { GitHostClient } from "./types";

export type HostClients = Partial<Record<GitHost, GitHostClient>>;

export function buildHostClients(cfg: { BITBUCKET_API_KEY: string | null; BITBUCKET_WORKSPACES: string[] }): HostClients {
  const clients: HostClients = { github: createGithubClient() };
  if (cfg.BITBUCKET_API_KEY) {
    clients.bitbucket = createBitbucketClient({ token: cfg.BITBUCKET_API_KEY, workspaces: cfg.BITBUCKET_WORKSPACES });
  }
  return clients;
}

let shared: HostClients | null = null;

/** Process-wide clients from .env (Bitbucket) and the gh CLI (GitHub). */
export function getHostClients(): HostClients {
  shared ??= buildHostClients(env);
  return shared;
}

export * from "./types";
