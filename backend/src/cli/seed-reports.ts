import { db, queryClient } from "../db/client";
import { readFile } from "node:fs/promises";
import { parseBaseline, seedBaseline } from "../lib/progress-report/seed";

const USAGE = "Usage: npm run seed-reports -- --project <id> --baseline <file.json>";
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

/**
 * Writes hand-counted baseline months as seed rows; safe to re-run. The baseline file holds
 * personal review numbers, so keep it outside git (see seed.ts for its shape).
 */
async function main(): Promise<number> {
  const projectId = Number(arg("--project"));
  const file = arg("--baseline");
  if (!Number.isInteger(projectId) || projectId <= 0 || !file) {
    console.error(USAGE);
    return 2;
  }
  try {
    const baseline = parseBaseline(JSON.parse(await readFile(file, "utf8")));
    const { inserted, skipped } = await seedBaseline(db, projectId, baseline);
    console.log(`Seeded project ${projectId}: inserted ${inserted}, skipped ${skipped} (already had a report).`);
    return 0;
  } catch (err) {
    console.error(`Seeding failed: ${(err as Error).message}`);
    return 1;
  }
}

main().then(async (code) => {
  await queryClient.end();
  process.exit(code);
});
