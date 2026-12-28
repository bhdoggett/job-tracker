import { describe, it, expect } from "vitest";
import { parseSwampWorkflow } from "./swamp-import";

const YAML = `
name: job-search
jobs:
  - name: main
    steps:
      - name: search-a
        task:
          type: behavior
          behavior: job-search
          methodName: search
          inputs:
            query: Junior developer at a food bank
            numResults: 25
            label: food
      - name: search-b
        task:
          behavior: job-search
          methodName: search
          inputs:
            query: Junior developer on boards
            includeDomains: [idealist.org]
            label: boards
      - name: verify
        task:
          behavior: job-verifier
          methodName: verify
          inputs:
            candidate: >-
              Early career developer.
            priorities: Do good work.
      - name: score
        task:
          behavior: jev
          methodName: triage_batch
          inputs:
            questions:
              location_fit:
                type: noul
                instructions: Can a person living in Exampletown, Ohio, United States take this job in \`job.description\`?
`;

describe("parseSwampWorkflow", () => {
  it("pulls searches, profile, priorities and location", () =>
    expect(parseSwampWorkflow(YAML)).toEqual({
      queries: [
        { label: "food", query: "Junior developer at a food bank" },
        { label: "boards", query: "Junior developer on boards", includeDomains: ["idealist.org"] },
      ],
      candidate: "Early career developer.",
      priorities: "Do good work.",
      location: "Exampletown, Ohio, United States",
    }));
  it("returns empties for an unrelated file", () =>
    expect(parseSwampWorkflow("name: other")).toEqual({ queries: [], candidate: null, priorities: null, location: null }));
});
