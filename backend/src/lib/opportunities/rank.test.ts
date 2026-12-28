import { describe, it, expect } from "vitest";
import { gateReason, rank } from "./rank";

const base = { attention: 0.1, values_conflict: 0.1, location_fit: 0.9, single_posting: 0.9, impact: 0.8, creative: 0.2, values_fit: 0.7, resume_fit: 0.6 };

describe("rank", () => {
  it("weighs passion, values and resume fit", () =>
    expect(rank(base)).toBeCloseTo((0.8 + 0.3 * 0.2) * 0.5 + 0.7 * 0.2 + 0.6 * 0.3));
  it("is null with a missing answer", () => {
    const { creative: _c, ...rest } = base;
    expect(rank(rest)).toBeNull();
  });
});

describe("gateReason", () => {
  it("passes a good listing", () => expect(gateReason(base)).toBeNull());
  it("fails on location first", () => expect(gateReason({ ...base, location_fit: 0.2, attention: 0.9 })).toBe("location does not work"));
  it("fails an attention business", () => expect(gateReason({ ...base, attention: 0.8 })).toBe("attention business"));
});
