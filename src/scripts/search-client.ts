// Browser side of search, shared by the nav's search box and the /search
// page: loads the index once, and renders a hit into the page.
import type { SearchData, SearchHit, SortOrder } from "../utils/search";

export interface SearchEngine {
  /** Collection key → display label, in display order. */
  collections: Record<string, string>;
  find(query: string): SearchHit[];
  sort(hits: SearchHit[], order: SortOrder): SearchHit[];
  /** A result row for `hit`, cloned from the page's result template. */
  render(hit: SearchHit, query: string): HTMLElement;
}

let data: Promise<SearchData> | undefined;
let engine: Promise<SearchEngine> | undefined;

/**
 * Starts downloading the site's text without indexing it yet. The download
 * runs off the main thread; indexing doesn't, so the nav's search box calls
 * this on opening and leaves loadSearch until its animation has finished.
 */
export function fetchSearchData(): Promise<SearchData> {
  data ??= fetch("/search.json").then((res) => res.json());
  return data;
}

/**
 * The search engine, created on first call: fetches the site's text and
 * indexes it. Both the text and MiniSearch itself (a dynamic import) stay off
 * the page until someone actually opens search.
 */
export function loadSearch(): Promise<SearchEngine> {
  engine ??= Promise.all([fetchSearchData(), import("../utils/search")]).then(
    ([data, { createSearchIndex, search, sortHits, excerpt }]) => {
      const index = createSearchIndex(data.docs);
      // SearchBox.astro carries the template, so every page with a nav has it.
      const template = document.querySelector<HTMLTemplateElement>(
        "#search-result-template",
      )!;

      return {
        collections: data.collections,
        find: (query) => search(index, query),
        sort: sortHits,
        render({ doc, terms }, query) {
          const row = template.content.firstElementChild!.cloneNode(
            true,
          ) as HTMLElement;
          const part = (name: string) =>
            row.querySelector<HTMLElement>(`[data-part="${name}"]`)!;

          row.querySelector("a")!.href = doc.href;
          // Title-less notes are listed by their timestamp.
          part("title").textContent = doc.title || doc.date || doc.href;
          part("meta").textContent = [
            data.collections[doc.collection],
            doc.title ? doc.date : undefined,
          ]
            .filter(Boolean)
            .join(" · ");
          // Built as text nodes and <mark>s, never innerHTML: the excerpt is
          // post text, which may contain angle brackets.
          part("excerpt").replaceChildren(
            ...excerpt(doc.text, query, terms).map(({ text, match }) => {
              if (!match) return text;
              const mark = document.createElement("mark");
              mark.className = "bg-red-100 text-inherit rounded-sm";
              mark.textContent = text;
              return mark;
            }),
          );
          return row;
        },
      };
    },
  );
  return engine;
}
