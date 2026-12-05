import { describe, it, expect } from "vitest";
import { mondayOf, classifyDue, bucketWeek, addDays } from "./today";

describe("addDays", () => {
  it("crosses month boundaries", () => expect(addDays("2026-11-30", 2)).toBe("2026-12-02"));
  it("goes backwards", () => expect(addDays("2026-12-01", -1)).toBe("2026-11-30"));
});

describe("mondayOf", () => {
  it.each([
    ["2026-12-04", "2026-11-30"],
    ["2026-11-30", "2026-11-30"],
    ["2026-12-06", "2026-11-30"],
  ])("%s -> %s", (d, m) => expect(mondayOf(d)).toBe(m));
});

describe("classifyDue", () => {
  const t = (dueDate: string | null) => ({ dueDate });

  it("groups and orders", () => {
    const r = classifyDue(
      [t("2026-12-10"), t("2026-12-01"), t("2026-12-04"), t("2026-11-20"), t(null), t("2026-12-20")],
      "2026-12-04"
    );
    expect(r.overdue.map((x) => x.dueDate)).toEqual(["2026-11-20", "2026-12-01"]);
    expect(r.today.map((x) => x.dueDate)).toEqual(["2026-12-04"]);
    expect(r.thisWeek.map((x) => x.dueDate)).toEqual(["2026-12-10"]);
  });

  it("includes weekend days within 6 days", () =>
    expect(classifyDue([t("2026-12-06")], "2026-12-04").thisWeek).toHaveLength(1));
});

describe("bucketWeek", () => {
  it("sums minutes per day Mon-Sun and skips null startedAt / outside week", () => {
    const r = bucketWeek(
      [
        { startedAt: "2026-11-30T00:00:00.000Z", durationMin: 60 },
        { startedAt: "2026-11-30T00:00:00.000Z", durationMin: 30 },
        { startedAt: new Date("2026-12-02T00:00:00.000Z"), durationMin: 120 },
        { startedAt: null, durationMin: 999 },
        { startedAt: "2026-12-05T00:00:00.000Z", durationMin: 45 },
        { startedAt: "2026-12-07T00:00:00.000Z", durationMin: 999 },
        { startedAt: "2026-12-01T00:00:00.000Z", durationMin: null },
      ],
      "2026-11-30"
    );
    expect(r).toEqual([
      { date: "2026-11-30", minutes: 90 },
      { date: "2026-12-01", minutes: 0 },
      { date: "2026-12-02", minutes: 120 },
      { date: "2026-12-03", minutes: 0 },
      { date: "2026-12-04", minutes: 0 },
      { date: "2026-12-05", minutes: 45 },
      { date: "2026-12-06", minutes: 0 },
    ]);
  });
});
