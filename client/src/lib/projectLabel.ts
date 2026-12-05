import type { Project } from "@job-tracker/shared";

/** Client column text: the client name, or "No client". */
export function clientLabel(p: Pick<Project, "clientName" | "hasClient">): string {
  return p.hasClient ? p.clientName : "No client";
}

/** "Name — Client" for project pickers; just the name when there is no client. */
export function projectLabel(p: Pick<Project, "name" | "clientName" | "hasClient">): string {
  return p.hasClient ? `${p.name} — ${p.clientName}` : p.name;
}

/** Rate text such as "$95.00/hr" or "$2000.00 fixed"; "—" when there is no client. */
export function rateLabel(p: Pick<Project, "rate" | "rateType" | "hasClient">): string {
  if (!p.hasClient) return "—";
  const amount = `$${parseFloat(p.rate).toFixed(2)}`;
  return p.rateType === "hourly" ? `${amount}/hr` : `${amount} fixed`;
}
