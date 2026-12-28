import { describe, it, expect } from "vitest";
import { exaSearcher, parsePostingLines, pickSearcher, searchPrompt } from "./search";

describe("parsePostingLines", () => {
  it("reads POSTING lines and ignores the rest", () =>
    expect(
      parsePostingLines("Here you go:\nPOSTING https://jobs.example/1 | Junior Dev at Acme | Remote; builds tools\nPOSTING https://jobs.example/2). | Web Dev at B\nnoise")
    ).toEqual([
      { url: "https://jobs.example/1", title: "Junior Dev at Acme", text: "Remote; builds tools" },
      { url: "https://jobs.example/2", title: "Web Dev at B" },
    ]));
});

describe("searchPrompt", () => {
  it("names the allowed sites", () =>
    expect(searchPrompt({ label: "b", query: "junior dev", includeDomains: ["idealist.org"] })).toContain("idealist.org"));
});

describe("exaSearcher", () => {
  it("maps results and sends the domain filter", async () => {
    let sent: Record<string, unknown> = {};
    const fakeFetch = (async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ results: [{ url: "https://a/1", title: "Dev", text: "body" }, { title: "no url" }] }));
    }) as unknown as typeof fetch;
    const hits = await exaSearcher("key", fakeFetch).search({ label: "boards", query: "q", includeDomains: ["x.org"] });
    expect(hits).toEqual([{ url: "https://a/1", title: "Dev", text: "body", label: "boards" }]);
    expect(sent.includeDomains).toEqual(["x.org"]);
  });
  it("throws on HTTP errors", async () => {
    const fakeFetch = (async () => new Response("bad key", { status: 401 })) as unknown as typeof fetch;
    await expect(exaSearcher("key", fakeFetch).search({ label: "a", query: "q" })).rejects.toThrow(/HTTP 401/);
  });
});

describe("pickSearcher", () => {
  it("is null with nothing configured", () => expect(pickSearcher({ exaKey: null, claude: null })).toBeNull());
  it("prefers Exa when its key is set", () => expect(pickSearcher({ exaKey: "k", claude: null })?.provider).toBe("exa"));
});
