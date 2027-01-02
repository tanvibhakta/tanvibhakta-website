// @ts-check
import { defineConfig } from "astro/config";

import tailwindcss from "@tailwindcss/vite";

import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import icon from "astro-icon";
import remarkBreaks from "remark-breaks";
import rehypeSlug from "rehype-slug";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import { rehypeAnchors } from "./src/plugins/rehype-anchors.mjs";
import { rehypeGallery } from "./src/plugins/rehype-gallery.mjs";
import { rehypeExternalLinks } from "./src/plugins/rehype-external-links.mjs";

const site = "https://tanvibhakta.in";

// https://astro.build/config
export default defineConfig({
  site,

  image: {
    // Responsive markdown images: srcset + sizes + lazy loading for every
    // relative ![]() image. Stabilized in Astro 5.10.
    layout: "constrained",
    // The prose column is md:w-1/2 (~50vw desktop); cap candidate widths so
    // browsers don't over-fetch. 1280 is also the width feeds.ts requests,
    // keeping the feed derivative shared with this set.
    breakpoints: [640, 960, 1280, 1600, 2048],
  },

  vite: {
    build: {
      // Vite embeds small files in the CSS as base64. For fonts that would
      // make every page download alphabets it never shows (+14KB of CSS);
      // as separate files the browser fetches only the ones a page needs.
      assetsInlineLimit: (file) =>
        file.endsWith(".woff2") ? false : undefined,
    },
    // Cast needed: @tailwindcss/vite types against vite 7 while astro bundles
    // vite 6, so the two Plugin types are structurally close but not identical.
    plugins: [
      /** @type {import("astro").ViteUserConfig["plugins"]} */ (
        /** @type {unknown} */ (tailwindcss())
      ),
    ],
  },

  markdown: {
    remarkPlugins: [remarkBreaks],
    rehypePlugins: [
      // Must come first: galleries absorb image-only paragraphs before
      // rehypeAnchors targets every <p> (see plugin header comment).
      rehypeGallery,
      rehypeSlug,
      [
        rehypeAutolinkHeadings,
        {
          behavior: "append",
          properties: {
            className: ["anchor-link"],
            ariaLabel: "Link to this section",
          },
          content: { type: "text", value: " #" },
          test: (/** @type {{ tagName?: string }} */ node) =>
            node.tagName !== "h1",
        },
      ],
      [
        rehypeAnchors,
        {
          skip: (/** @type {{ path?: string } | undefined} */ file) =>
            /[\\/]posts[\\/](poetry|notes)[\\/]/.test(file?.path ?? ""),
        },
      ],
      // Off-site links open in a new tab and carry an icon saying so.
      [rehypeExternalLinks, { site }],
    ],
  },

  redirects: {
    // '/weeknotes': {
    //   status: 302,
    //   destination: 'https://tanvibhakta.mataroa.blog'
    // },
    "/resume": {
      status: 301,
      destination: "/resume.pdf",
    },
    "/code": {
      status: 301,
      destination: "https://github.com/tanvibhakta",
    },
    "/ai": {
      status: 301,
      destination: "/ai-policy",
    },
    // Moved from the blog to notes.
    "/blog/notes-on-running": {
      status: 301,
      destination: "/2026may16-01",
    },
    // Sveltia saved the published wishlist as wishlist-1 while a draft held
    // wishlist.md; links to the old slug may already be out.
    "/wishlist-1": {
      status: 301,
      destination: "/wishlist",
    },
  },

  integrations: [
    mdx(),
    icon(),
    sitemap({
      // Keep admin tooling, machine-readable feeds, draft review pages, and
      // underscore-prefixed fixture pages (e.g. /_anchor-fixture) out of the
      // sitemap.
      filter: (page) =>
        !page.includes("/admin") &&
        !page.endsWith("/feed.xml") &&
        !new URL(page).pathname.startsWith("/drafts/") &&
        !/\/_/.test(new URL(page).pathname),
    }),
  ],
});
