/**
 * Normalize a git remote URL or "owner/name" string to lowercase "owner/name".
 * Host is ignored so https, scp-style SSH and ssh:// remotes all match.
 * Returns null when the input has fewer than two path segments.
 */
export function normalizeRepo(input: string): string | null {
  let s = input.trim();
  // Browser URLs pasted from GitHub/GitLab: drop the page path after the repo.
  s = s.replace(/\/(-|tree|blob|pull|pulls|issues|commit|commits|compare|actions|merge_requests)\/.*$/, "");
  s = s.replace(/\/+$/, "").replace(/\.git$/i, "");
  // scp-style "git@host:owner/name" -> "git@host/owner/name"
  s = s.replace(/^([^/:]+@[^/:]+):/, "$1/");
  s = s.replace(/^[a-z+]+:\/\//i, "");
  const parts = s.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  return parts.slice(-2).join("/").toLowerCase();
}
