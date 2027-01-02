# Tanvi's web home

[![Netlify Status](https://api.netlify.com/api/v1/badges/93203410-0cf6-43bd-8527-49e274e0e091/deploy-status)](https://app.netlify.com/sites/tanvibhakta/deploys)

This project uses astro.

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command             | Action                                                  |
| :------------------ | :------------------------------------------------------ |
| `pnpm install`      | Installs dependencies                                   |
| `pnpm dev`          | Starts local dev server at `localhost:4321`             |
| `pnpm build`        | Build your production site to `./dist/`                 |
| `pnpm preview`      | Preview your build locally, before deploying            |
| `pnpm test`         | Run tests with Vitest                                   |
| `pnpm img <file>`   | Optimize an image for posts (≤3000px WebP, no metadata) |
| `pnpm astro ...`    | Run CLI commands like `astro add`, `astro check`        |
| `pnpm astro --help` | Get help using the Astro CLI                            |

### Git Hooks

Pre-commit hook runs automatically:

- **lint-staged**: Formats staged files with Prettier
- **tests**: Runs the test suite

## 🧪 Tests

| Test                                    | What it does                                                                                                                                                                                                                                                                                                                             |
| :-------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `linkChecker.test.ts`                   | Builds site, validates all internal links resolve to existing files                                                                                                                                                                                                                                                                      |
| `feeds.test.ts`                         | Tests RSS feed config, collection exclusions, markdown→HTML rendering                                                                                                                                                                                                                                                                    |
| `horizontal-scroll.integration.test.ts` | Loads every built page in headless Chromium at 375px and 1280px; fails if any page scrolls sideways. Needs `pnpm exec playwright install --only-shell chromium` once, or `PLAYWRIGHT_CHROMIUM_PATH` set to an existing Chromium binary. That fallback may not match the build Playwright expects, so a result there can differ from CI's |

## ✍️ Writing Content

### Scheduling a post

In Sveltia, choose a future **Publish Date**, turn **Draft** off and save.
This works for Blog, Poetry, Weeknotes and Digital Garden. Turn Draft back
on to cancel and restore the shareable draft link. Scheduled posts have no
site URL until publication. The Markdown stays visible on GitHub.

Every save builds the site. When a post is pending, Netlify runs an hourly
check at the minute of the next publication, rounded up to a whole minute.
Only a due post triggers a rebuild. Any build publishes all due posts and
removes the timer if the queue is empty. A failed build retries next hour.

For a new Netlify site, create a [build hook](https://docs.netlify.com/build/configure-builds/build-hooks/)
for `main` and store its URL in `SCHEDULED_POSTS_BUILD_HOOK` for production
functions. Keep this URL secret. The build only writes the next timestamp
and schedule into the [generated function](https://docs.netlify.com/build/frameworks/frameworks-api/#netlifyv1functions).

**Links in markdown:** Always use relative paths, not full URLs.

```markdown
<!-- ✅ Do this -->

[my post](/blog/my-post)

<!-- ❌ Not this -->

[my post](http://localhost:4321/blog/my-post)
```

Relative paths work in both dev and production. The link checker validates them on every commit.

## 📜 Custom Scripts

### transform-files.cjs

Transforms Mataroa blog export files to Astro-compatible frontmatter format.

**Example:**

```bash
node src/utils/transform-files.cjs posts/weeknotes
```

This script converts Mataroa's markdown format (with title and date in the content) to Astro's YAML frontmatter format. It can be run multiple times safely on the same files.
