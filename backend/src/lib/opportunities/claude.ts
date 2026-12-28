import Anthropic from "@anthropic-ai/sdk";

export const CLAUDE_MODEL = "claude-opus-5-6";

/** Server-side refusal fallback: on a policy decline the API retries on its default fallback model. */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/**
 * True when an Anthropic credential is set in the environment (.env is loaded
 * into process.env by lib/env.ts). The SDK also reads an `ant auth login`
 * profile, so a run may still work without one; this only gates the UI hint.
 */
export function hasClaudeCredentials(): boolean {
  return Boolean(
    process.env.ANTHROPIC_API_KEY?.trim() ||
      process.env.ANTHROPIC_AUTH_TOKEN?.trim() ||
      process.env.ANTHROPIC_PROFILE?.trim()
  );
}

let client: Anthropic | null = null;

export function claudeClient(): Anthropic {
  client ??= new Anthropic();
  return client;
}
