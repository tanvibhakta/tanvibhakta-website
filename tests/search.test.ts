import { describe, expect, test } from "vitest";
import {
  createSearchIndex,
  excerpt,
  search,
  sortHits,
  wordEndings,
  type SearchDoc,
  type SearchHit,
} from "../src/utils/search";
import { markdownToText, mdxToText } from "../src/utils/markdown-text";
import { SEARCH_COLLECTIONS } from "../src/utils/search-collections";
import fs from "node:fs";

const doc = (over: Partial<SearchDoc> & { href: string }): SearchDoc => ({
  collection: "blog",
  title: "",
  text: "",
  ...over,
});

const docs: SearchDoc[] = [
  doc({
    href: "/weeknotes/one",
    collection: "weeknotes",
    title: "Week of April 1st",
    text: "I wrote my weeknotes on the train to Bangalore.",
  }),
  doc({
    href: "/blog/quotes",
    title: "Favourite quotes",
    text: "A collection of quotes about sound design and whimsy.",
  }),
  doc({
    href: "/blog/sound",
    title: "Sound design for interfaces",
    text: "Every click deserves a noise.",
  }),
  doc({
    href: "/2026oct05-01",
    collection: "notes",
    date: "3:49pm · Mon, Oct 5 2026",
    text: "Took notes at the design meetup.",
  }),
];

const index = createSearchIndex(docs);
const hrefs = (query: string) =>
  search(index, query).map((hit) => hit.doc.href);

describe("wordEndings", () => {
  test("lists the word and each ending down to two letters", () => {
    expect(wordEndings("notes")).toEqual(["notes", "otes", "tes", "es"]);
  });

  test("a two-letter word is its own only ending", () => {
    expect(wordEndings("at")).toEqual(["at"]);
  });
});

describe("search", () => {
  test("matches a whole word, ignoring case", () => {
    expect(hrefs("BANGALORE")).toEqual(["/weeknotes/one"]);
  });

  test("matches the start of a word", () => {
    expect(hrefs("bangal")).toEqual(["/weeknotes/one"]);
  });

  test("matches inside a word", () => {
    expect(hrefs("eknot")).toEqual(["/weeknotes/one"]);
  });

  test("matches the end of a word", () => {
    expect(hrefs("otes").sort()).toEqual([
      "/2026oct05-01",
      "/blog/quotes",
      "/weeknotes/one",
    ]);
  });

  test("forgives a typo in a longer word", () => {
    expect(hrefs("weeknoets")).toEqual(["/weeknotes/one"]);
  });

  test("a typo never matches through a word ending", () => {
    // "notes" is one edit from "otes", the ending of "quotes". It should
    // find notes and weeknotes, not quotes.
    expect(hrefs("notes").sort()).toEqual(["/2026oct05-01", "/weeknotes/one"]);
  });

  test("does not forgive typos in short words", () => {
    expect(hrefs("teh")).toEqual([]);
  });

  test("requires every word of the query", () => {
    expect(hrefs("sound whimsy")).toEqual(["/blog/quotes"]);
  });

  test("mixes a typo and an inside-word match in one query", () => {
    expect(hrefs("bangalroe eknot")).toEqual(["/weeknotes/one"]);
  });

  test("ranks a title match above a body match", () => {
    expect(hrefs("sound design")).toEqual(["/blog/sound", "/blog/quotes"]);
  });

  test("an empty query returns nothing", () => {
    expect(hrefs("   ")).toEqual([]);
  });

  test("returns the stored document with each hit", () => {
    const [hit] = search(index, "meetup");
    expect(hit.doc).toEqual(docs[3]);
  });
});

describe("sortHits", () => {
  const hit = (href: string, time?: number): SearchHit => ({
    doc: doc({ href, time }),
    terms: [],
  });
  const hits = [hit("/b", 2), hit("/undated"), hit("/c", 3), hit("/a", 1)];
  const order = (sorted: SearchHit[]) => sorted.map((h) => h.doc.href);

  test("keeps best-match order by default", () => {
    expect(sortHits(hits, "")).toBe(hits);
  });

  test("newest first, undated last", () => {
    expect(order(sortHits(hits, "newest"))).toEqual([
      "/c",
      "/b",
      "/a",
      "/undated",
    ]);
  });

  test("oldest first, undated still last", () => {
    expect(order(sortHits(hits, "oldest"))).toEqual([
      "/a",
      "/b",
      "/c",
      "/undated",
    ]);
  });
});

describe("excerpt", () => {
  const long =
    "The first sentence is filler that goes on for a while so the match is far away. " +
    "Then at last we reach the weeknotes paragraph, which is the one we want to show. " +
    "After it comes more filler, and more, and more, until the text runs out of things to say.";

  test("centres on the first match and marks it", () => {
    const parts = excerpt(long, "eknot");
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(["eknot"]);
    expect(parts[0]).toEqual({ text: "…", match: false });
    expect(parts.at(-1)).toEqual({ text: "…", match: false });
    expect(parts.map((p) => p.text).join("")).toContain("weeknotes paragraph");
  });

  test("marks what was typed, not the longer indexed term it matched", () => {
    const parts = excerpt(long, "eknot", ["eknotes"]);
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(["eknot"]);
  });

  test("falls back to the matched terms for a typo", () => {
    const parts = excerpt(long, "weeknoets", ["weeknotes"]);
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual([
      "weeknotes",
    ]);
  });

  test("keeps the text's own capitalisation", () => {
    const parts = excerpt("Went to Bangalore today.", "bangalore");
    expect(parts).toEqual([
      { text: "Went to ", match: false },
      { text: "Bangalore", match: true },
      { text: " today.", match: false },
    ]);
  });

  test("with no match in the text, returns its opening unmarked", () => {
    const parts = excerpt(long, "zebra");
    expect(parts.every((p) => !p.match)).toBe(true);
    expect(parts[0].text.startsWith("The first sentence")).toBe(true);
  });
});

describe("markdownToText", () => {
  test("keeps the words and drops the markup", () => {
    expect(
      markdownToText(
        "## A *loud* heading\n\nSome [link text](https://example.com/path) and `code`.",
      ),
    ).toBe("A loud heading\nSome link text and code.");
  });

  test("keeps image alt text and captions, not paths", () => {
    expect(markdownToText('![a red door](images/door.webp "Front door")')).toBe(
      "a red door Front door",
    );
  });

  test("keeps list items, quotes and code blocks", () => {
    expect(markdownToText("- one\n- two\n\n> quoted\n\n```\nlet x\n```")).toBe(
      "one\ntwo\nquoted\nlet x",
    );
  });

  test("drops raw HTML tags but keeps the text around them", () => {
    expect(markdownToText("before <sup>[citation needed]</sup> after")).toBe(
      "before [citation needed] after",
    );
  });
});

describe("mdxToText", () => {
  test("drops import/export blocks and JSX tags, keeps the prose", () => {
    const source = [
      'import Layout from "../layouts/Layout.astro";\nimport { x } from "y";',
      'export const page = {\n  // a comment\n  title: "Work",\n};',
      "<Layout frontmatter={page}>",
      "I contract regularly.",
      "## Appsmith",
      "</Layout>",
    ].join("\n\n");
    expect(mdxToText(source)).toBe("I contract regularly.\nAppsmith");
  });

  test("keeps prose that merely mentions import or export", () => {
    expect(mdxToText("We import tea.\n\nThey export it again.")).toBe(
      "We import tea.\nThey export it again.",
    );
  });
});

describe("SEARCH_COLLECTIONS", () => {
  test("covers every collection in content.config.ts", () => {
    // Read as text: content.config.ts imports astro:content, which vitest
    // can't load.
    const source = fs.readFileSync("src/content.config.ts", "utf8");
    const declared = source
      .match(/export const collections = \{([^}]*)\}/)![1]
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean);
    expect([...SEARCH_COLLECTIONS].sort()).toEqual(declared.sort());
  });
});
