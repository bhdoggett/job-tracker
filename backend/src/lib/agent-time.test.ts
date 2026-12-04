import { describe, it, expect } from "vitest";
import { parseAgentTimeEntry } from "./agent-time";

describe("parseAgentTimeEntry", () => {
  const base = { repo: "a/b", hours: 2.5, date: "2026-12-04" };

  it("turns hours into minutes and applies defaults", () =>
    expect(parseAgentTimeEntry(base)).toEqual({
      ok: true,
      value: {
        repo: "a/b",
        durationMin: 150,
        date: "2026-12-04",
        notes: null,
        taskIds: [],
        markDone: true,
      },
    }));

  it("rounds hours to the nearest minute", () => {
    const r = parseAgentTimeEntry({ ...base, hours: 1 / 3 });
    expect(r.ok && r.value.durationMin).toBe(20);
  });

  it("keeps task ids unique and honours markDone false", () => {
    const r = parseAgentTimeEntry({ ...base, taskIds: [3, 3, 7], markDone: false });
    expect(r.ok && r.value.taskIds).toEqual([3, 7]);
    expect(r.ok && r.value.markDone).toBe(false);
  });

  it.each([0, -1, 25, "2"])("rejects hours %s", (hours) => {
    const r = parseAgentTimeEntry({ ...base, hours });
    expect(!r.ok && r.fields.hours).toBeTruthy();
  });

  it("requires a real date", () => {
    const r = parseAgentTimeEntry({ ...base, date: "2026-02-30" });
    expect(!r.ok && r.fields.date).toBeTruthy();
  });

  it("rejects non-integer task ids", () => {
    const r = parseAgentTimeEntry({ ...base, taskIds: [1.5] });
    expect(!r.ok && r.fields.taskIds).toBeTruthy();
  });
});
