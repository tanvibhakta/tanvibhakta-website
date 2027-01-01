// Client-side search over every published post, page and note.
//
// The browser downloads the plain text of the site once (/search.json) and
// builds a MiniSearch index from it; nothing is sent to a server. The site is
// under 100k words, so the text is ~190 KB gzipped and indexing takes a
// fraction of a second.
//
// What a query term matches:
//   - the start of a word ("week" finds "weeknotes") — MiniSearch's prefix
//     search over the word fields;
//   - a typo of a word ("weeknoets") — MiniSearch's fuzzy search over the
//     word fields;
//   - the middle or end of a word ("eknot", "notes" in "weeknotes") — the
//     word-endings fields, below.
//
// Why word endings: MiniSearch, like most inverted indexes, can only look a
// term up from its first letter. Indexing every ending of each word
// ("weeknotes", "eeknotes", "eknotes", …) turns "is inside a word" into
// "starts one of its endings", which a prefix search can answer.
//
// The endings live in their own fields so typo matching never runs over
// them: one edit away from "notes" is "otes", an ending of "quotes" and
// "votes", so fuzzy search across endings returns far too much.
//
// Kept free of astro:content so the browser bundle and the tests can share
// it.
import MiniSearch, { type Query, type SearchResult } from "minisearch";

/** What /search.json serves: the documents, and a display name per collection. */
export interface SearchData {
  /** Collection key → label, in display order. */
  collections: Record<string, string>;
  docs: SearchDoc[];
}

/** One searchable document. */
export interface SearchDoc {
  /** Site-relative URL; also the document's id. */
  href: string;
  /** Collection key, e.g. "blog" — what the collection filter compares. */
  collection: string;
  source?: string;
  tags?: string[];
  /** Plain-text title; empty for title-less notes. */
  title: string;
  /**
   * Publish date, already formatted for display. Title-less notes are listed
   * by this instead of a title, so theirs is a full timestamp.
   */
  date?: string;
  /** Publish time in milliseconds, for sorting by date. */
  time?: number;
  /** The body as plain text. */
  text: string;
}

const WORD_FIELDS = ["title", "text"];
const ENDING_FIELDS = ["titleEndings", "textEndings"];

// Endings shorter than this aren't indexed, so a query must be this long to
// match the tail of a word. Two letters is the shortest useful query.
const MIN_ENDING_LENGTH = 2;

// Typos are only forgiven in words longer than this. Shorter words are one
// edit away from most of the dictionary: "teh" as a one-typo query matched
// 215 of 234 documents when measured against the real posts.
const MIN_FUZZY_LENGTH = 4;

/** Every ending of a word, the word itself included: "note" → note, ote, te. */
export function wordEndings(word: string): string[] {
  const endings = [word];
  for (let i = 1; i <= word.length - MIN_ENDING_LENGTH; i++)
    endings.push(word.slice(i));
  return endings;
}

export function createSearchIndex(docs: SearchDoc[]): MiniSearch<SearchDoc> {
  const index = new MiniSearch<SearchDoc>({
    idField: "href",
    fields: [...WORD_FIELDS, ...ENDING_FIELDS],
    storeFields: ["href", "collection", "title", "date", "time", "text"],
    // The endings fields read the same source text as the word fields.
    extractField: (doc, field) =>
      doc[field.replace(/Endings$/, "") as "title" | "text"],
    processTerm: (term, field) => {
      const word = term.toLowerCase();
      return field && ENDING_FIELDS.includes(field) ? wordEndings(word) : word;
    },
    searchOptions: {
      // A query is looked up as typed, never expanded into its own endings.
      processTerm: (term) => term.toLowerCase(),
    },
  });
  index.addAll(docs);
  return index;
}

export interface SearchHit {
  doc: SearchDoc;
  /** The indexed terms the query matched, for highlighting. */
  terms: string[];
}

/** Documents matching every word of the query, best first. */
export function search(
  index: MiniSearch<SearchDoc>,
  query: string,
): SearchHit[] {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  // Each word may match as a word (start of word, or a typo) or inside a
  // word; every word of the query must match somehow.
  const tree: Query = {
    combineWith: "AND",
    queries: words.map((word): Query => {
      const asWord: Query = {
        queries: [word],
        fields: WORD_FIELDS,
        combineWith: "AND",
        prefix: true,
        fuzzy: (term) => (term.length >= MIN_FUZZY_LENGTH ? 0.2 : false),
        // Whole-word matches outrank matches inside a word, and a title
        // outranks the body.
        boost: { title: 6, text: 2 },
      };
      const insideWord: Query = {
        queries: [word],
        fields: ENDING_FIELDS,
        combineWith: "AND",
        prefix: true,
        boost: { titleEndings: 3, textEndings: 1 },
      };
      return { combineWith: "OR", queries: [asWord, insideWord] };
    }),
  };

  return index.search(tree).map((result: SearchResult) => ({
    doc: {
      href: result.href,
      collection: result.collection,
      title: result.title,
      date: result.date,
      time: result.time,
      text: result.text,
    },
    terms: result.terms,
  }));
}

/** "" keeps search()'s own order: best match first. */
export type SortOrder = "" | "newest" | "oldest";

/**
 * Hits reordered by publish date. Undated documents (hand-built pages) go
 * last either way, and ties keep their best-match order.
 */
export function sortHits(hits: SearchHit[], order: SortOrder): SearchHit[] {
  if (!order) return hits;
  const direction = order === "newest" ? -1 : 1;
  return [...hits].sort((a, b) => {
    const [x, y] = [a.doc.time, b.doc.time];
    if (x === undefined || y === undefined)
      return Number(x === undefined) - Number(y === undefined);
    return (x - y) * direction;
  });
}

export interface ExcerptPart {
  text: string;
  match: boolean;
}

const EXCERPT_BEFORE = 60;
const EXCERPT_AFTER = 140;

/**
 * A window of `text` around the first place the query matched, split into
 * matched and unmatched parts so the caller can mark the matches. With no
 * match in the body (a title-only hit), the text's opening is returned
 * unmarked.
 */
export function excerpt(
  text: string,
  query: string,
  matchedTerms: string[] = [],
): ExcerptPart[] {
  const lower = text.toLowerCase();
  const typed = query.toLowerCase().split(/\s+/).filter(Boolean);
  const inText = (needle: string) => lower.includes(needle);
  // Mark what was typed. The indexed terms are only needed for a typed word
  // that isn't in the text as written, i.e. a typo: they hold its correction.
  const needles = [
    ...new Set(
      typed.every(inText) ? typed : [...typed, ...matchedTerms].filter(inText),
    ),
  ]
    // Longest first, so "weeknotes" is marked whole rather than as "week".
    .sort((a, b) => b.length - a.length);

  const first = Math.min(...needles.map((needle) => lower.indexOf(needle)));
  const anchor = Number.isFinite(first) ? first : 0;

  let start = Math.max(0, anchor - EXCERPT_BEFORE);
  let end = Math.min(text.length, anchor + EXCERPT_AFTER);
  // Snap to word boundaries so the window doesn't open or close mid-word.
  if (start > 0) start = text.indexOf(" ", start) + 1 || start;
  if (end < text.length) end = text.lastIndexOf(" ", end) || end;

  const parts: ExcerptPart[] = [];
  const push = (part: string, match: boolean) => {
    if (part) parts.push({ text: part, match });
  };
  if (start > 0) push("…", false);
  let cursor = start;
  while (cursor < end) {
    let next = -1;
    let hit = "";
    for (const needle of needles) {
      const at = lower.indexOf(needle, cursor);
      // Earliest match wins; on a tie the longer needle, sorted first, stays.
      if (at !== -1 && at < end && (next === -1 || at < next)) {
        next = at;
        hit = needle;
      }
    }
    if (next === -1) break;
    push(text.slice(cursor, next), false);
    const hitEnd = Math.min(next + hit.length, end);
    push(text.slice(next, hitEnd), true);
    cursor = hitEnd;
  }
  push(text.slice(cursor, end), false);
  if (end < text.length) push("…", false);
  return parts;
}
