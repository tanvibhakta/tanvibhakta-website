import type { APIRoute } from "astro";
import { SECTIONS, STANDALONE_PAGES } from "../content.config";
import { getEntryPath, getPublishedEntries } from "../utils/collections";
import {
  formatLongDate,
  formatNoteTimestamp,
  noteWallClockToInstant,
} from "../utils/date-helpers";
import { markdownToText, mdxToText } from "../utils/markdown-text";
import { getNoteSlugs } from "../utils/notes";
import { SEARCH_COLLECTIONS } from "../utils/search-collections";
import type { SearchData, SearchDoc } from "../utils/search";
import { titleText } from "../utils/title-markdown";

// Source of the hand-built pages written in MDX (work.mdx), keyed by path,
// so their prose can be indexed like a post's.
const mdxPageSources = import.meta.glob<string>("./*.mdx", {
  query: "?raw",
  import: "default",
  eager: true,
});

/**
 * Hand-built routes (/work, /stats, …) aren't collection entries, so they are
 * listed from the page registry instead, filed under Pages. An .astro page's
 * words only exist once it is rendered, so it is findable by its title and
 * blurb; an .mdx page also gets its body.
 */
function standalonePages(): SearchDoc[] {
  return (
    Object.values(STANDALONE_PAGES)
      // The search page needn't find itself.
      .filter(({ href }) => href !== STANDALONE_PAGES.search.href)
      .map(({ href, title, description }) => {
        // "/" has no file of its own name, and so no source.
        const source = mdxPageSources[`.${href}.mdx`];
        return {
          href,
          collection: "pages",
          title,
          text: source ? mdxToText(source) : description,
        };
      })
  );
}

// The plain text of every published entry, fetched by the browser the first
// time search is opened and indexed there (see src/utils/search.ts).
export const GET: APIRoute = async () => {
  // Notes are permalinked by day slug at the root, not by filename id.
  const noteSlugs = await getNoteSlugs();

  const perCollection = await Promise.all(
    SEARCH_COLLECTIONS.map(async (name) =>
      (await getPublishedEntries(name))
        // Underscore-prefixed pages are test fixtures, as on /sitemap.
        .filter((entry) => !entry.id.startsWith("_"))
        .map((entry): SearchDoc => {
          const { data } = entry;
          const isNote = entry.collection === "notes";
          const publishedOn = "publishedOn" in data ? data.publishedOn : null;
          return {
            href: isNote
              ? `/${noteSlugs.get(entry.id)}`
              : getEntryPath(name, entry.id),
            collection: name,
            // File identity survives note permalink renumbering. Only published,
            // taggable entries participate in the home server's review queue.
            ...("tags" in data
              ? { source: entry.filePath, tags: data.tags }
              : {}),
            title: "title" in data ? titleText(data.title) : "",
            date: publishedOn
              ? isNote
                ? formatNoteTimestamp(publishedOn)
                : formatLongDate(publishedOn)
              : undefined,
            // Notes store a naive IST wall clock; sorting needs the instant.
            time: publishedOn
              ? (isNote
                  ? noteWallClockToInstant(publishedOn)
                  : publishedOn
                ).getTime()
              : undefined,
            text: markdownToText(entry.body ?? ""),
          };
        }),
    ),
  );

  const payload: SearchData = {
    collections: Object.fromEntries(
      SEARCH_COLLECTIONS.map((name) => [
        name,
        name === "pages" ? "Pages" : SECTIONS[name].title,
      ]),
    ),
    docs: [...perCollection.flat(), ...standalonePages()],
  };
  return new Response(JSON.stringify(payload), {
    headers: { "Content-Type": "application/json" },
  });
};
