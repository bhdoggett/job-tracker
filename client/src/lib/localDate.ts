/** Today's date on this machine as YYYY-MM-DD (same rule the backend uses for "today"). */
export function localToday(): string {
  return new Date().toLocaleDateString("en-CA");
}
