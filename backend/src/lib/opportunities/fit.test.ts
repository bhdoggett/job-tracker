import { describe, it, expect } from "vitest";
import { assessFit, placeTerms } from "./fit";

describe("assessFit", () => {
  it("rejects senior titles", () => expect(assessFit("Senior Software Engineer", "")).toEqual({ fit: "rejected", reasons: ["too senior"] }));
  it("rejects non-software titles", () => expect(assessFit("Program Coordinator", "").fit).toBe("rejected"));
  it("rejects listings asking for many years", () =>
    expect(assessFit("Software Engineer", "Requires 5+ years of professional experience").reasons).toContain("asks for 5+ years"));
  it("rejects ad tech", () => expect(assessFit("Web Developer", "We build a programmatic advertising platform").fit).toBe("rejected"));
  it("calls a junior, nearby, purposeful job strong", () => {
    const r = assessFit("Junior Web Developer", "A nonprofit fighting poverty. Hybrid in Arlington.", "Arlington, Virginia");
    expect(r.fit).toBe("strong");
    expect(r.reasons).toContain("remote or nearby");
  });
  it("counts remote as nearby without a location", () =>
    expect(assessFit("Junior Developer", "Fully remote").reasons).toContain("remote or nearby"));
  it("is possible when level and place are unclear", () => expect(assessFit("Software Developer", "Build apps").fit).toBe("possible"));
});

describe("placeTerms", () => {
  it("splits and drops the country", () => expect(placeTerms("Springfield, Virginia; United States")).toEqual(["springfield", "virginia"]));
});
