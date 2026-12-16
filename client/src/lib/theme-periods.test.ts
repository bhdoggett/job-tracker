import { describe, it, expect } from "vitest";
import type { MonthlyReport, ReportThemes } from "@job-tracker/shared";
import { periodThemes } from "./theme-periods";

const themes = (basis: ReportThemes["basis"], counts: ReportThemes["counts"]): ReportThemes => ({
  basis, model: null, counts, quotes: [], aiInventionFlags: [], selfReviewAsks: [], goalsNote: "",
});
const report = (month: string, source: MonthlyReport["source"], t: ReportThemes | null): MonthlyReport => ({
  id: 1, projectId: 1, month, source, metrics: {} as never, themes: t, themesError: null, narrative: null, summaryMd: "", generatedAt: "",
});

describe("periodThemes", () => {
  it("uses the seed period counts while the period has no generated months", () => {
    expect(periodThemes([report("2026-11-01", "seed", themes("period", { wrong_layer: 14 })), report("2026-12-01", "seed", null)]))
      .toEqual([{ period: "2026-11", counts: { wrong_layer: 14 }, partial: false }]);
  });

  it("drops the seed once a month of the period is generated, and marks it partial", () => {
    expect(periodThemes([
      report("2026-11-01", "seed", themes("period", { wrong_layer: 14 })),
      report("2026-12-01", "generated", themes("month", { wrong_layer: 3, naming: 1 })),
    ])).toEqual([{ period: "2026-11", counts: { wrong_layer: 3, naming: 1 }, partial: true }]);
  });

  it("sums two generated months", () => {
    expect(periodThemes([
      report("2027-01-01", "generated", themes("month", { wrong_layer: 1 })),
      report("2027-02-01", "generated", themes("month", { wrong_layer: 2, reinvented: 1 })),
    ])).toEqual([{ period: "2027-01", counts: { wrong_layer: 3, reinvented: 1 }, partial: false }]);
  });

  it("marks a period partial when a generated month has no themes", () => {
    expect(periodThemes([
      report("2027-01-01", "generated", themes("month", { wrong_layer: 1 })),
      report("2027-02-01", "generated", null),
    ])[0].partial).toBe(true);
  });
});
