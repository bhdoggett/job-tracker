import { describe, it, expect } from "vitest";
import { monthRange, monthStart, periodOf, previousMonth, toMonthKey } from "./months";

describe("months", () => {
  it("previousMonth crosses the year", () => {
    expect(previousMonth(new Date(2027, 0, 1, 0, 5))).toBe("2026-12-01");
    expect(previousMonth(new Date(2026, 11, 15))).toBe("2026-11-01");
  });

  it("monthRange is local midnight on the 1st, end exclusive", () => {
    const { start, end } = monthRange("2026-12-01");
    expect(start).toEqual(new Date(2026, 11, 1));
    expect(end).toEqual(new Date(2027, 0, 1));
  });

  it("monthStart and toMonthKey", () => {
    expect(monthStart(new Date(2026, 4, 17, 13))).toEqual(new Date(2026, 4, 1));
    expect(toMonthKey(new Date(2026, 4, 17))).toBe("2026-05-01");
  });

  it("periodOf pairs Jan–Feb … Nov–Dec", () => {
    expect(periodOf("2026-12-01")).toBe("2026-11");
    expect(periodOf("2026-11-01")).toBe("2026-11");
    expect(periodOf("2027-01-01")).toBe("2027-01");
    expect(periodOf("2026-06-01")).toBe("2026-05");
  });
});
