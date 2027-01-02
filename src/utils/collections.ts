import { getCollection } from "astro:content";
import {
  COLLECTION_SEGMENTS,
  SECTIONS,
  type collections,
} from "../content.config";
import { getNoteSlugs } from "./notes";
import { TAGGED_COLLECTIONS } from "./tagged-collections";

export type CollectionName = keyof typeof collections;

/** Site-relative URL for a published entry. */
export function getEntryPath(collectionName: CollectionName, id: string) {
  const segment = COLLECTION_SEGMENTS[collectionName];
  return segment ? `/${segment}/${id}` : `/${id}`;
}

export const SCHEDULED_COLLECTIONS = [
  "blog",
  "weeknotes",
  "poetry",
  "digitalGarden",
] as const satisfies readonly CollectionName[];

type PublicationEntry = {
  collection: string;
  data: { draft?: boolean; publishedOn?: Date };
};

// Keep one cutoff throughout a static build, even if a post comes due
// between generating its route, the feeds and the next publication time.
const buildTime = Date.now();

export function publicationState({ collection, data }: PublicationEntry) {
  if (data.draft) return "draft";
  // Notes store local wall time and pages only have a calendar date.
  if (
    SCHEDULED_COLLECTIONS.some((name) => name === collection) &&
    data.publishedOn &&
    data.publishedOn.getTime() > (import.meta.env.DEV ? Date.now() : buildTime)
  )
    return "scheduled";
  return "published";
}

export const isPublished = (entry: PublicationEntry) =>
  publicationState(entry) === "published";

export async function getPublishedEntries<C extends CollectionName>(
  collectionName: C,
) {
  return getCollection(collectionName, isPublished);
}

/** Collections whose entries carry a publishedOn date (all but `pages`). */
export type DatedCollectionName = Exclude<CollectionName, "pages">;

/**
 * The prev/next contract for section navigation: produced by EntryPage
 * (hrefs via getEntryPath), passed through ProseLayout, rendered by
 * SectionFooter.
 */
export type Neighbour = { href: string; title: string };
export type SectionNav = {
  noun: string;
  prev: Neighbour | null;
  next: Neighbour | null;
};

type DatedEntry = { id: string; data: { publishedOn: Date } };

/**
 * Ascending chronological comparator, the single home for publishedOn
 * ordering. Ties (identical timestamps, e.g. legacy date-only frontmatter)
 * break on entry id so ordering is deterministic rather than dependent on
 * file discovery order.
 */
export function byPublishedOn(a: DatedEntry, b: DatedEntry): number {
  return (
    a.data.publishedOn.getTime() - b.data.publishedOn.getTime() ||
    a.id.localeCompare(b.id)
  );
}

/** Descending variant of byPublishedOn, for listings and feeds. */
export function newestFirst(a: DatedEntry, b: DatedEntry): number {
  return byPublishedOn(b, a);
}

/**
 * Published entries in chronological order. "newestFirst" (the default)
 * matches listing pages and feeds; "oldestFirst" is prev/next reading order.
 */
export async function getPublishedEntriesSorted<C extends DatedCollectionName>(
  collectionName: C,
  order: "newestFirst" | "oldestFirst" = "newestFirst",
) {
  const entries = await getPublishedEntries(collectionName);
  return entries.sort(order === "newestFirst" ? newestFirst : byPublishedOn);
}

// Only explicit drafts get a shareable preview. Scheduled posts have no route.
export async function getDraftEntries(collectionName: CollectionName) {
  return getCollection(
    collectionName,
    (entry) => publicationState(entry) === "draft",
  );
}

/**
 * All published posts from the tagged collections (see TAGGED_COLLECTIONS),
 * annotated with their collection's display label and their page href.
 */
export async function getAllTaggedPosts() {
  // Notes are permalinked by day slug at the root, not by filename id.
  const noteSlugs = await getNoteSlugs();
  const perCollection = await Promise.all(
    TAGGED_COLLECTIONS.map(async (name) =>
      (await getPublishedEntries(name)).map((p) => ({
        ...p,
        label: SECTIONS[name].title,
        href:
          name === "notes"
            ? `/${noteSlugs.get(p.id)}`
            : getEntryPath(name, p.id),
      })),
    ),
  );
  return perCollection.flat();
}

/**
 * The tags in use across a set of posts, deduplicated and sorted. Tags are
 * free-form (typed directly on posts in the CMS), so the posts themselves
 * are the source of truth for which tags exist.
 */
export function collectTags(posts: { data: { tags?: string[] } }[]): string[] {
  return [...new Set(posts.flatMap((p) => p.data.tags ?? []))].sort();
}

export async function getAllTags(): Promise<string[]> {
  return collectTags(await getAllTaggedPosts());
}
