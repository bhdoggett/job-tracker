import { describe, it, expect } from "vitest";
import type { Opportunity } from "@job-tracker/shared";
import { compareOpportunities, hiddenReason, isFresh, scorePercent, tabOf } from "./opportunities";

const o = (over: Partial<Opportunity>): Opportunity => ({
  id: 1, url: "https://x", title: "Dev", employer: null, excerpt: "", sources: [], duplicates: [],
  verdict: "open", verdictReason: "posted 2 days ago", httpStatus: 200, datePosted: null, validThrough: null,
  fit: "possible", fitReasons: [], answers: null, summary: null, score: null, gate: null, scoredAt: null,
  status: "new", statusChangedAt: null, firstSeenAt: "2026-12-20T00:00:00Z", lastCheckedAt: "2026-12-20T00:00:00Z",
  ...over,
});

describe("tabOf", () => {
  it("puts open new listings on New", () => expect(tabOf(o({}))).toBe("new"));
  it("hides closed, rejected, gated and dismissed", () => {
    expect(tabOf(o({ verdict: "closed" }))).toBe("hidden");
    expect(tabOf(o({ fit: "rejected" }))).toBe("hidden");
    expect(tabOf(o({ gate: "attention business" }))).toBe("hidden");
    expect(tabOf(o({ status: "dismissed" }))).toBe("hidden");
  });
  it("keeps saved and applied even when closed", () => {
    expect(tabOf(o({ status: "saved", verdict: "closed" }))).toBe("saved");
    expect(tabOf(o({ status: "applied" }))).toBe("applied");
  });
});

describe("hiddenReason", () => {
  it("explains a rejection", () => expect(hiddenReason(o({ fit: "rejected", fitReasons: ["too senior"] }))).toBe("too senior"));
  it("is null for a visible listing", () => expect(hiddenReason(o({}))).toBeNull());
});

describe("compareOpportunities", () => {
  it("sorts by score, then open first, then fit, then newest", () => {
    const list = [
      o({ id: 1, score: null, verdict: "unverified" }),
      o({ id: 2, score: 0.4 }),
      o({ id: 3, score: 0.9 }),
      o({ id: 4, score: null, verdict: "open", fit: "strong" }),
      o({ id: 5, score: null, verdict: "open" }),
    ];
    expect(list.sort(compareOpportunities).map((x) => x.id)).toEqual([3, 2, 4, 5, 1]);
  });
});

describe("scorePercent", () => {
  it("caps at 100", () => expect(scorePercent(1.12)).toBe(100));
  it("rounds", () => expect(scorePercent(0.456)).toBe(46));
  it("passes null", () => expect(scorePercent(null)).toBeNull());
});

describe("isFresh", () => {
  it("is fresh within a week", () => expect(isFresh(o({}), Date.parse("2026-12-24T00:00:00Z"))).toBe(true));
  it("is stale after", () => expect(isFresh(o({}), Date.parse("2027-01-10T00:00:00Z"))).toBe(false));
});
