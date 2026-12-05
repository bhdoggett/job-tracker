/** "TheoTech, acme" -> ["theotech", "acme"] */
export function parseWorkspaces(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
}
