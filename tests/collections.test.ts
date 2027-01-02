import { describe, it, expect, vi, beforeEach } from "vitest";

// The real getCollection is overloaded against Astro's generated collection
// types; the tests drive it with plain fixture entries, so the mock uses this
// looser signature instead (same pattern as feeds.test.ts).
type TestEntry = {
  id: string;
  collection: string;
  data: { publishedOn: Date; draft?: boolean };
};

const mocks = vi.hoisted(() => ({
  getCollection: vi.fn(
    async (_name: string, filter?: (entry: TestEntry) => boolean) => {
      const entries: TestEntry[] = [];
      return filter ? entries.filter(filter) : entries;
    },
  ),
}));

// Mock the astro:content module
vi.mock("astro:content", () => ({
  getCollection: mocks.getCollection,
}));

// Mock the content config to avoid import issues
vi.mock("../src/content.config", () => ({
  collections: {
    blog: {},
    weeknotes: {},
    poetry: {},
    digitalGarden: {},
    notes: {},
    pages: {},
  },
  COLLECTION_SEGMENTS: {
    blog: "blog",
    weeknotes: "weeknotes",
    poetry: "poetry",
    digitalGarden: "digital-garden",
    notes: "notes",
    pages: "",
  },
  SECTIONS: {
    blog: { href: "/blog", title: "Blog", description: "" },
    poetry: { href: "/poetry", title: "Poetry", description: "" },
    weeknotes: { href: "/weeknotes", title: "Weeknotes", description: "" },
    digitalGarden: {
      href: "/digital-garden",
      title: "Digital Garden",
      description: "",
    },
  },
}));

import {
  byPublishedOn,
  newestFirst,
  getPublishedEntriesSorted,
  getDraftEntries,
  publicationState,
} from "../src/utils/collections";

import { GET as nextPublication } from "../src/pages/next-publication.json";

const entry = (id: string, publishedOn: string, draft = false): TestEntry => ({
  id,
  collection: "blog",
  data: { publishedOn: new Date(publishedOn), draft },
});

describe("byPublishedOn", () => {
  it("orders entries chronologically, oldest first", () => {
    const posts = [
      entry("newest", "2026-02-08T23:00:00+05:30"),
      entry("oldest", "2025-04-03"),
      entry("middle", "2025-04-06"),
    ];
    expect(posts.sort(byPublishedOn).map((p) => p.id)).toEqual([
      "oldest",
      "middle",
      "newest",
    ]);
  });

  it("breaks identical-timestamp ties on id, not input order", () => {
    // Legacy date-only frontmatter all parses to midnight UTC; the id
    // tie-break keeps ordering deterministic regardless of file discovery.
    const posts = [
      entry("day-2", "2025-04-03"),
      entry("day-0", "2025-04-03"),
      entry("day-1", "2025-04-03"),
    ];
    expect(posts.sort(byPublishedOn).map((p) => p.id)).toEqual([
      "day-0",
      "day-1",
      "day-2",
    ]);
  });
});

describe("newestFirst", () => {
  it("is the exact reverse of byPublishedOn", () => {
    const posts = [
      entry("a", "2025-01-01"),
      entry("b", "2026-01-01"),
      entry("c", "2025-06-01"),
    ];
    const ascending = [...posts].sort(byPublishedOn).map((p) => p.id);
    const descending = [...posts].sort(newestFirst).map((p) => p.id);
    expect(descending).toEqual(ascending.toReversed());
  });
});

describe("getPublishedEntriesSorted", () => {
  beforeEach(() => {
    mocks.getCollection.mockImplementation(async (_name, filter) => {
      const entries = [
        entry("draft-post", "2026-05-01", true),
        entry("old-post", "2025-04-03"),
        entry("new-post", "2026-02-08"),
      ];
      return filter ? entries.filter(filter) : entries;
    });
  });

  it("defaults to newest first and excludes drafts", async () => {
    const sorted = await getPublishedEntriesSorted("blog");
    expect(sorted.map((p) => p.id)).toEqual(["new-post", "old-post"]);
  });

  it("returns oldest first for prev/next reading order", async () => {
    const sorted = await getPublishedEntriesSorted("blog", "oldestFirst");
    expect(sorted.map((p) => p.id)).toEqual(["old-post", "new-post"]);
  });
});

describe("scheduled publishing", () => {
  it("reserves preview links for drafts and schedules only the earliest pending post", async () => {
    const later = new Date(Date.now() + 86400000);
    const first = new Date(Date.now() + 3600000);
    const posts = [
      entry("later", later.toISOString()),
      entry("draft", first.toISOString(), true),
      { ...entry("first", first.toISOString()), collection: "poetry" },
    ];
    mocks.getCollection.mockImplementation(async (name, filter) =>
      posts.filter(
        (post) => post.collection === name && (!filter || filter(post)),
      ),
    );
    expect(await getPublishedEntriesSorted("blog")).toEqual([]);
    expect((await getDraftEntries("blog")).map((p) => p.id)).toEqual(["draft"]);
    expect(await (await nextPublication()).json()).toBe(first.getTime());
    posts[2].data.draft = true;
    expect(await (await nextPublication()).json()).toBe(later.getTime());
    posts[0].data.draft = true;
    expect(await (await nextPublication()).json()).toBeNull();
  });

  it("publishes at the selected instant and leaves notes and pages alone", () => {
    const time = new Date("2030-06-03T10:00:00+05:30");
    const post = entry("post", time.toISOString());
    vi.useFakeTimers();
    try {
      vi.setSystemTime(time.getTime() - 1);
      expect(publicationState(post)).toBe("scheduled");
      for (const collection of ["pages", "notes"]) {
        expect(publicationState({ ...post, collection })).toBe("published");
      }
      vi.setSystemTime(time);
      expect(publicationState(post)).toBe("published");
    } finally {
      vi.useRealTimers();
    }
  });
});
