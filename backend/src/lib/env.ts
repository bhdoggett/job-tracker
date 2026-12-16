import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { parseWorkspaces } from "./env-parse";

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, "../../../.env") });

export const env = {
  DATABASE_URL:
    process.env.DATABASE_URL ??
    (() => {
      throw new Error("DATABASE_URL not set");
    })(),
  PORT: parseInt(process.env.PORT ?? "3001", 10),
  ENCRYPTION_KEY:
    process.env.ENCRYPTION_KEY ??
    (() => {
      throw new Error("ENCRYPTION_KEY not set");
    })(),
  /** Bitbucket scoped API token (read-only). Optional: Bitbucket features are off without it. */
  BITBUCKET_API_KEY: process.env.BITBUCKET_API_KEY?.trim() || null,
  /** Claude API key for progress-report themes. Optional: themes are skipped without it. */
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY?.trim() || null,
  /** Extra Bitbucket workspaces to list repos from (comma list). */
  BITBUCKET_WORKSPACES: parseWorkspaces(process.env.BITBUCKET_WORKSPACES),
  /** Exa search API key. Optional: the opportunity finder uses Claude's web search without it. */
  EXA_API_KEY: process.env.EXA_API_KEY?.trim() || null,
};
