import { describe, expect, it } from "vitest";
import { buildWordStats, type WordSource } from "../src/utils/word-stats";

const source = (over: Partial<WordSource>): WordSource => ({
  section: "Blog",
  sectionHref: "/blog",
  year: 2026,
  body: "one two three",
  ...over,
});

describe("buildWordStats", () => {
  const stats = buildWordStats([
    source({}),
    source({ year: 2025, body: "one two" }),
    source({
      section: "Pages",
      sectionHref: undefined,
      year: undefined,
      body: "one two three four",
    }),
  ]);

  it("totals words and posts", () => {
    expect(stats.words).toBe(9);
    expect(stats.posts).toBe(3);
  });

  it("tallies sections, most words first", () => {
    expect(stats.bySection).toEqual([
      { label: "Blog", href: "/blog", words: 5, posts: 2 },
      { label: "Pages", href: undefined, words: 4, posts: 1 },
    ]);
  });

  it("tallies years newest first, leaving undated pages out", () => {
    expect(stats.byYear.map(({ label, words }) => [label, words])).toEqual([
      ["2026", 3],
      ["2025", 2],
    ]);
  });
});
