/**
 * A project with no client (personal work, or the business's own product) has
 * no rate and is never invoiced. The columns stay NOT NULL, so such a project
 * stores placeholder values.
 */
export const NO_CLIENT_DEFAULTS = {
  clientName: "",
  rateType: "hourly",
  rate: "0",
  autoInvoiceEnabled: false,
} as const;

/**
 * Returns the request body with billing fields cleared when it marks the
 * project as having no client. Other bodies come back unchanged.
 */
export function applyNoClientDefaults<T extends Record<string, unknown>>(body: T): T {
  if (body.hasClient !== false) return body;
  return { ...body, ...NO_CLIENT_DEFAULTS };
}
