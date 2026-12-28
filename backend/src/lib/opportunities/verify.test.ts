import { describe, it, expect } from "vitest";
import { checkListing, classify, closurePhrase, jobPosting, mapLimit, titleKey, urlKey, visibleText } from "./verify";

const NOW = new Date("2026-12-20T12:00:00Z");
const posting = (fields: Record<string, unknown>) =>
  `<html><script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", ...fields })}</script><body>Apply now</body></html>`;

describe("visibleText", () => {
  it("drops scripts, styles and tags", () =>
    expect(visibleText("<style>x{}</style><p>Hello&nbsp;<b>there</b></p><script>bad()</script>")).toBe("Hello there"));
});

describe("jobPosting", () => {
  it("finds a JobPosting inside @graph", () => {
    const html = `<script type="application/ld+json">{"@graph":[{"@type":"Organization"},{"@type":"JobPosting","title":"Dev"}]}</script>`;
    expect(jobPosting(html)?.title).toBe("Dev");
  });
  it("skips broken JSON", () => expect(jobPosting(`<script type="application/ld+json">{nope</script>`)).toBeNull());
});

describe("classify", () => {
  it("is open only with a recent posting date", () =>
    expect(classify(200, posting({ datePosted: "2026-12-10" }), NOW, 60)).toMatchObject({ verdict: "open", reason: "posted 10 days ago" }));
  it("is unverified with no date", () => expect(classify(200, "<p>Job</p>", NOW, 60).verdict).toBe("unverified"));
  it("is unverified when old", () => expect(classify(200, posting({ datePosted: "2026-01-01" }), NOW, 60).verdict).toBe("unverified"));
  it("is closed on 404", () => expect(classify(404, "", NOW, 60)).toMatchObject({ verdict: "closed", reason: "HTTP 404" }));
  it("is closed past validThrough", () =>
    expect(classify(200, posting({ datePosted: "2026-12-10", validThrough: "2026-12-15" }), NOW, 60).verdict).toBe("closed"));
  it("is closed when the page says so", () =>
    expect(classify(200, "<p>This position has been filled.</p>", NOW, 60).verdict).toBe("closed"));
  it("is unverified when fetch failed", () => expect(classify(null, "", NOW, 60).reason).toBe("fetch failed"));
});

describe("closurePhrase", () => {
  it("catches common notices", () => expect(closurePhrase("Sorry, we're not accepting applications")).toBeTruthy());
});

describe("titleKey / urlKey", () => {
  it("strips site suffixes", () => expect(titleKey("Junior Developer - Careers at Acme")).toBe("junior developer"));
  it("strips mirror-site domains and locations", () => {
    expect(titleKey("Software Engineer II | remotenex.us")).toBe(titleKey("Software Engineer II | remoteglide.online"));
    expect(titleKey("Junior Dev at X · the United States")).toBe("junior dev at x");
  });
  it("keeps employer suffixes apart", () => expect(titleKey("Engineer | Acme")).not.toBe(titleKey("Engineer | Beta")));
  it("is 16 hex chars and stable", () => {
    expect(urlKey("https://a.example/1")).toMatch(/^[0-9a-f]{16}$/);
    expect(urlKey("https://a.example/1")).toBe(urlKey("https://a.example/1"));
  });
});

describe("checkListing", () => {
  it("reads title and employer from posting data when the search gave no title", async () => {
    const html = posting({ title: "Web Developer", datePosted: "2026-12-18", hiringOrganization: { name: "Good Org" }, description: "<p>Build tools</p>" });
    const c = await checkListing({ url: "https://x/1", title: "", label: "a" }, { now: NOW, maxAgeDays: 60, fetcher: async () => ({ status: 200, html }) });
    expect(c).toMatchObject({ title: "Web Developer at Good Org", employer: "Good Org", verdict: "open" });
    expect(c.excerpt).toContain("Build tools");
  });
  it("falls back to the search copy when blocked, and still spots a closure", async () => {
    const c = await checkListing(
      { url: "https://x/2", title: "Dev", text: "This job has expired", label: "a" },
      { now: NOW, maxAgeDays: 60, fetcher: async () => { throw new Error("blocked"); } }
    );
    expect(c).toMatchObject({ verdict: "closed", status: null, excerpt: "This job has expired" });
  });
});

describe("mapLimit", () => {
  it("keeps order", async () => expect(await mapLimit([3, 1, 2], 2, async (n) => n * 2)).toEqual([6, 2, 4]));
});
