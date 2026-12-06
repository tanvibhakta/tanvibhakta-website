import readingTime from "reading-time";

/** One published post or page, reduced to what the word counts need. */
export type WordSource = {
  /** Display name of the section it belongs to, e.g. "Weeknotes". */
  section: string;
  /** The section's index page; missing for sections without one (Pages). */
  sectionHref?: string;
  /** Missing for standalone pages that have no publish date. */
  year?: number;
  body: string;
};

export type WordTally = {
  label: string;
  href?: string;
  words: number;
  posts: number;
};

/**
 * Word counts for /stats: the total, and a tally per section and per year.
 * Words are counted by `reading-time`, the same counter
 * behind each post's "min read", so the two never disagree.
 */
export function buildWordStats(sources: WordSource[]) {
  const counted = sources.map((source) => ({
    ...source,
    words: readingTime(source.body).words,
  }));

  const tally = (
    key: (s: (typeof counted)[number]) => string | undefined,
    href: (s: (typeof counted)[number]) => string | undefined,
  ) => {
    const groups = new Map<string, WordTally>();
    for (const source of counted) {
      const label = key(source);
      if (label === undefined) continue;
      const group = groups.get(label) ?? {
        label,
        href: href(source),
        words: 0,
        posts: 0,
      };
      group.words += source.words;
      group.posts += 1;
      groups.set(label, group);
    }
    return [...groups.values()];
  };

  return {
    words: counted.reduce((sum, s) => sum + s.words, 0),
    posts: counted.length,
    bySection: tally(
      (s) => s.section,
      (s) => s.sectionHref,
    ).sort((a, b) => b.words - a.words),
    // Newest year first; undated pages are left out of this list.
    byYear: tally(
      (s) => s.year?.toString(),
      () => undefined,
    ).sort((a, b) => b.label.localeCompare(a.label)),
  };
}
