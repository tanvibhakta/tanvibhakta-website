// The collections search covers, in the order their filter chips and
// result counts are shown. Kept free of astro imports, like
// tagged-collections.ts, so tests can check it against content.config.ts: a
// new collection must be added here to become searchable.
export const SEARCH_COLLECTIONS = [
  "blog",
  "weeknotes",
  "notes",
  "poetry",
  "digitalGarden",
  "pages",
] as const;

export type SearchCollectionName = (typeof SEARCH_COLLECTIONS)[number];
