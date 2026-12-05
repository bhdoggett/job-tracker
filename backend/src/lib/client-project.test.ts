import { describe, it, expect } from "vitest";
import { applyNoClientDefaults } from "./client-project";

describe("applyNoClientDefaults", () => {
  it("clears billing fields for a project with no client", () => {
    expect(
      applyNoClientDefaults({
        name: "Garden planner",
        hasClient: false,
        clientName: "Someone",
        rateType: "fixed",
        rate: "500",
        autoInvoiceEnabled: true,
      })
    ).toEqual({
      name: "Garden planner",
      hasClient: false,
      clientName: "",
      rateType: "hourly",
      rate: "0",
      autoInvoiceEnabled: false,
    });
  });

  it("leaves a client project unchanged", () => {
    const body = { name: "Site", hasClient: true, clientName: "Acme", rate: "100" };
    expect(applyNoClientDefaults(body)).toBe(body);
  });

  it("leaves a body without hasClient unchanged", () => {
    const body = { status: "completed" };
    expect(applyNoClientDefaults(body)).toBe(body);
  });
});
