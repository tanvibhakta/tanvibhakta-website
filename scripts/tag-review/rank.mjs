// The archive is too sparsely tagged to train a classifier. Compare the
// post with tag definitions, and separately look for recurring topics.
const descriptions = new Map([
  [
    "ai-usage",
    "Using AI and large language models, workflows, patterns, critique and observations",
  ],
  [
    "reviews",
    "Reviews of books, films, anthologies, media, concerts, restaurants and cafes",
  ],
  ["konkani", "Konkani language, identity and culture"],
  ["philosophy", "Reflections on values, definitions and ways of thinking"],
  ["health", "Health"],
]);

const aliases = new Map([
  ["learn", "learning"],
  ["asleep", "sleep"],
  ["thought", "thoughts"],
  ["chunks", "chunking"],
]);
const words = (text) => text.toLowerCase().match(/\b[a-z]{2,}\b/g) ?? [];
const common = new Set(
  words(
    "about after again almost already always another around because before being better could doing every everything finally first found going getting great having ideas instead itself later might never other people perhaps point really right should simply something started still their there these thing things think those through today using wanted where which while would yourself re ve don want need got am few use why done via else away able next went etc ie yes lot does didn put keep doing llm llms ai wish spent",
  ),
);

export const body = (post) =>
  (post.title + " " + post.text).replace(/\s+/g, " ").trim();
const dot = (v, u) => v.reduce((sum, x, i) => sum + x * u[i], 0);
export function vocabulary(posts, stopWords) {
  const existing = new Set(posts.flatMap((p) => p.tags));
  const skip = new Set([...common, ...existing, ...words(stopWords)]);
  const counts = new Map();
  const terms = (text) =>
    words(text)
      .map((w) => aliases.get(w) ?? w)
      .filter((w) => !skip.has(w));
  for (const p of posts)
    for (const word of new Set(terms(body(p))))
      counts.set(word, (counts.get(word) ?? 0) + 1);
  return { existing, counts, terms };
}

// The three-post rule comes from TAGGING_WORK.md. Count a term at most
// once per document, even when the post repeats it many times.
export async function suggest(post, vocab, embed) {
  const text = body(post);
  if (!text) return { tags: [] };
  const v = await embed(text);
  const tokens = new Set(words(text));
  const known = [];
  for (const tag of vocab.existing) {
    const definition = descriptions.get(tag) ?? tag.replaceAll("-", " ");
    // The trial mistook a Kannada note for Konkani. A nearby language
    // alone isn't evidence for this specific identity tag.
    if (tag === "konkani" && !tokens.has("konkani") && tokens.has("kannada"))
      continue;
    known.push({ tag, score: dot(v, await embed(definition)), definition });
  }
  known.sort((a, b) => b.score - a.score);
  const best = known[0];
  const tags = [];
  // The largest incorrect lead in the archive trial was .0567. Only
  // show a close match as tentative unless the post names the tag.
  const named = (tag) =>
    tokens.has(tag) || (tag === "reviews" && tokens.has("review"));
  const supported = (k) =>
    k.score > 0.481 ||
    words(k.definition).some(
      (w) =>
        !common.has(w) &&
        tokens.has(w) &&
        !["and", "of", "on", "in"].includes(w),
    );
  if (
    best &&
    !post.tags.includes(best.tag) &&
    (named(best.tag) ||
      (supported(best) && (!known[1] || best.score - known[1].score > 0.057)))
  )
    tags.push(best.tag);

  let top = best?.score ?? 0,
    proposal;
  for (const word of new Set(vocab.terms(text))) {
    if (vocab.counts.get(word) < 3 || vocab.existing.has(word + "s")) continue;
    const score = dot(v, await embed(word));
    if (score > top) {
      proposal = word;
      top = score;
    }
  }
  if (proposal) tags.push(proposal);
  if (!tags.length && best && !post.tags.includes(best.tag))
    return { tags: [best.tag], possible: best.tag };
  return { tags };
}
