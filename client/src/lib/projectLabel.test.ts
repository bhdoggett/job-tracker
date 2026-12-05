import { describe, it, expect } from "vitest";
import { clientLabel, projectLabel, rateLabel } from "./projectLabel";

const client = { name: "Site", clientName: "Acme", hasClient: true, rate: "95", rateType: "hourly" as const };
const noClient = { name: "Garden", clientName: "", hasClient: false, rate: "0", rateType: "hourly" as const };

describe("project labels", () => {
  it("names the client of a client project", () => {
    expect(clientLabel(client)).toBe("Acme");
    expect(projectLabel(client)).toBe("Site — Acme");
  });

  it("handles a project with no client", () => {
    expect(clientLabel(noClient)).toBe("No client");
    expect(projectLabel(noClient)).toBe("Garden");
  });

  it("formats rates", () => {
    expect(rateLabel(client)).toBe("$95.00/hr");
    expect(rateLabel({ ...client, rateType: "fixed", rate: "2000" })).toBe("$2000.00 fixed");
    expect(rateLabel(noClient)).toBe("—");
  });
});
