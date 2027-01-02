# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Cross-tool agent rules (worktree workflow) live in AGENTS.md, imported here:

@AGENTS.md

## Development Commands

See README.md for the full list of commands including dev server, build, and test.

## Project Architecture

This is an Astro-based personal website with a content-driven architecture:

### Content Collections System

The site uses Astro's content collections defined in `src/content.config.ts`:

- **blog**: Blog posts in `/posts/blog/` with title and publishedOn frontmatter
- **poetry**: Poetry posts in `/posts/poetry/` with title and publishedOn frontmatter
- **weeknotes**: Weekly notes in `/posts/weeknotes/` with title and publishedOn frontmatter

Each collection uses glob loaders to automatically discover markdown files in their respective directories.

### Page Structure

- Dynamic routes use `[...slug].astro` pattern for content collections
- Index pages provide listing views for each content type
- Content is rendered using Astro's `getCollection()` and `render()` APIs

### Layouts

- `Layout.astro`: Base HTML layout with meta tags, analytics, and IndieAuth setup
- `ProseLayout.astro`: Content-focused layout for blog posts and articles

### Redirects

External redirects configured in `astro.config.mjs`:

- `/weeknotes` → https://tanvibhakta.mataroa.blog (external weeknotes)
- `/resume` → `/resume.pdf`
- `/code` → https://github.com/tanvibhakta

### Styling

Uses Tailwind CSS 4.x with @tailwindcss/vite plugin and @tailwindcss/typography for content styling.

**Reach for Tailwind utilities first.** New components should carry their
styling in `class` attributes, not an Astro scoped `<style>` block. Scoped CSS
is the exception, and each surviving block exists for a reason that a utility
can't cover:

- **Styling elements the component doesn't author.** `ul`/`li` coming out of a
  slot or markdown have no `class` to hang a utility on — hence the bare
  element selectors in `sitemap.astro` and `weeknotes/index.astro`, and the
  `:global(h1)` override in `ProseLayout.astro`.
- **Layouts with no utility equivalent**, e.g. `sitemap.astro`'s
  `grid-template-columns: max-content 1fr` with `display: contents` rows.
- **Winning a specificity fight cheaply.** Global CSS lives outside
  `@layer`, so an unlayered rule beats every Tailwind utility. A scoped block
  is also unlayered, which is why `.arrow-link`'s underline rules override
  prose. In Tailwind, the same override needs `!` — see SiteFooter's
  `text-inherit!`, which beats the global `a` color.

Site-wide element defaults, `@theme`/`@plugin` config, and classes emitted by
rehype plugins (`.anchor-link`) belong in `src/styles/global.css`.

### Fonts

- Open Sans and Literata are npm packages (`@fontsource/…`) imported in
  `global.css` and served from our own domain. Don't add a Google Fonts
  `@import`: it blocks the first render on another server.
- `/_astro/*` files are cached for a year (`netlify.toml`); their names change
  with their contents.

### Images

- Post images live in a sibling `images/` folder per collection
  (e.g. `posts/blog/images/`) and are referenced relatively from markdown:
  `![alt](images/foo.webp)`.
- One profile everywhere: ≤3000px longest edge, WebP q95, metadata stripped.
  `pnpm img <file>` produces it (via `src/utils/image-profile.ts`, which the
  Telegram notes webhook shares); Sveltia's upload transform matches it; a
  pre-commit guard (`scripts/check-image-metadata.ts` via lint-staged, with a
  CI backstop) enforces it.
- Adjacent image lines, or image-only paragraphs separated by blank lines,
  group into a `<figure class="gallery">` (gallery grid + lightbox); any
  intervening prose breaks the group.
- Captions are image titles (`![alt](src "caption")`), one per photo: a lone
  image gets the gallery's `<figcaption>`; in a group, each titled image is
  wrapped in its own `<figure>` cell. The img keeps its `title`, which the
  lightbox shows as that slide's caption.
- Full design: `docs/plans/2026-09-07-colocated-images-design.md`.
- Photos sent to the Telegram notes bot become notes with images in
  `posts/notes/images/` (albums → one gallery note). Design:
  `docs/plans/2026-10-05-telegram-photo-notes-design.md`.

### Stats page

- `/stats` counts every link in published posts' and pages' markdown at
  build time (`src/utils/link-census.ts`).
- It also counts words per section and per year
  (`src/utils/word-stats.ts`), with the same counter as each post's
  "min read".
- Outgoing links are filed by two hand-maintained files: `src/data/people.json`
  (a name and the sites that are theirs) wins first, then
  `src/data/platforms.json` (section heading → domains, e.g. Aggregators,
  References); everything else lands under Blogs & Publications.
- A site is `domain` (covers subdomains) or `domain/path` (a profile on a
  shared platform, e.g. `instagram.com/<handle>`).

### Search

- Search runs entirely in the browser. `/search.json` serves every published
  entry as plain text; the first time search is opened the browser fetches it
  and builds a MiniSearch index (`src/utils/search.ts`, which explains how
  inside-word and typo matching work).
- Two surfaces share that index (`src/scripts/search-client.ts`): the
  magnifying glass opens `SearchBox.astro` over the nav bar (in `Nav.astro`
  and the home page's `Header.astro`) with the top matches underneath, and
  Enter goes to `/search`, the full results, which can be narrowed to one
  collection and sorted by best match, newest or oldest.
- A new collection becomes searchable by adding it to
  `src/utils/search-collections.ts`; a test fails until it is.
- Hand-built pages come from `STANDALONE_PAGES`, filed under Pages: `.astro`
  pages are findable by title and blurb only, `.mdx` pages also by their body.

### Footnotes

- Markdown footnotes (`[^1]`) render as Astro's GFM footnotes: a numbered
  list at the bottom of the entry, which feeds link to.
- On the site, clicking a footnote number also opens a copy of the footnote
  under the citing paragraph (or at the end of the citing list item),
  without scrolling (`src/utils/inline-footnotes.ts`, loaded on every page
  by `Layout.astro`). Without JavaScript the number jumps to the bottom list.

### Code Quality

- ESLint with TypeScript support configured in `eslint.config.js`
- Prettier + lint-staged + Husky for pre-commit formatting and tests (see README for details)

## Development Notes

- Content files should follow the established frontmatter schema (title, publishedOn)
- New content types require updates to both `src/content.config.ts` and corresponding page routes
- The site deploys to Netlify with build status badge in README
