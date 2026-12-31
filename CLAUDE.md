# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Personal technical blog for sahebansari.com (Saheb Ansari, author of TerraPDF / TerraFluent). Eleventy 3 static site with Nunjucks templates, Markdown posts, and one hand-written CSS design system (Geist type, indigo→violet→pink→orange gradients, light and dark themes). Intentionally plain: no CSS framework, no bundler, no client-side framework — vanilla JS only. Deployed to GitHub Pages by `.github/workflows/pages.yml` on every push to `main` (Node 22, `npm ci`, `npm run build`, publish `_site/`). Custom domain via `src/CNAME`.

## Commands

```bash
npm start            # dev server at http://localhost:8080 (eleventy --serve)
npm run build        # delete _site/ then full build
npm run check        # validate _site/, links, JSON-LD, feeds, topics & series
npm run watch        # rebuild on change, no server
npm run debug        # build with DEBUG=Eleventy* logging
npm run og | featured | icons   # run one image generator standalone into _site/assets/images
```

There are no unit tests or linters, but `npm run check` (`scripts/check-site.js`) validates `_site/` after builds and runs automatically in `.github/workflows/check.yml` (PRs) and `.github/workflows/pages.yml` (deploys). On Windows PowerShell, if script execution blocks `npm`, use `npm.cmd run build`.

## Architecture

**Config lives entirely in `.eleventy.js`**: input `src/`, output `_site/`, layouts in `src/_includes/layouts/`. Markdown and HTML are preprocessed by Nunjucks, so `{{ }}`/`{% %}` in post bodies is interpreted (escape it in code samples with `{% raw %}`). Custom Nunjucks filters (`dateFilter`, `htmlDateString`, `rfc822`, `rfc3339`, `absoluteUrl`, `wordCount`, `stripHtml`, `truncate`, `json`, `urlencode`, `slugify`, `relatedPosts`, `coverSrcset`, `tocItems`) are defined there; `absoluteUrl` hardcodes `https://sahebansari.com`.

**Generated images — nothing binary is committed.** An `eleventy.before` hook calls the three modules in `scripts/`, which build SVG strings and rasterize them to PNG with `@resvg/resvg-js` using the bundled Inter fonts in `scripts/fonts/` (so output is identical across OSes/CI). They write directly into `_site/assets/images/`:
- `og/<post-slug>.png` + `og/default.png` + `og/project-<name>.png` for the case studies (1200×630 social cards, from post front matter via `gray-matter`)
- `featured/<post-slug>-<width>.webp` (post covers at 480, 800, 1200 and 1600 px, resized with `sharp`; these are what pages show) and `featured/<post-slug>.png` (1600×900, only for the image sitemap); the drawing on a cover comes from the post's first topic (`MOTIFS` in the script, so a new topic needs one); orphans are deleted
- Windows tile / PWA icons derived from `src/assets/images/logo.svg`

OG/featured are incremental: an image is skipped if newer than both its source post and the generator script, so editing a generator script regenerates everything it owns. Templates reference these paths by convention: `head-seo.njk` uses `/assets/images/og/<fileSlug>.png` for posts (front matter `ogImage` overrides), and `post.njk` / `post-card.njk` use the WebP covers through the `coverSrcset` filter and a `sizes` attribute (keep it in step with the card layout) unless the post sets `image`. Because `_site/` is the generators' only output, `npm run clean` wipes them and the next build recreates them.

**Collections** (in `.eleventy.js`):
- `posts` — `src/posts/**/*.md`, newest first.
- `postsByCategory` — grouped by front matter `category` (default `"Article"`), slugified (`.NET` → `net`, `&` → `and`); paginated by `src/pages/blog-category.njk` into `/blog/category/<slug>/`. Kept only so old links work: they are noindex and nothing links to them; the site is browsed by topic.
- `postsByTopic` — curated from `src/_data/topics.json`, which lists post **file slugs** per topic; paginated by `src/pages/blog-topic.njk` into `/blog/topic/<slug>/`. A new post is not in any topic until added there; topics with no matching posts are dropped.
- `sitemap` — all pages minus feeds/assets; consumed by `src/sitemap.njk`.

**Library versions**: `src/_data/libraries.json` is the only place current TerraPDF / TerraFluent version numbers live; templates use `{{ libraries.<key>.version }}`. After a NuGet release, update that file. Versions inside posts are dated facts and stay as written.

**Case studies**: `src/pages/projects/<name>.njk`, served at `/projects/<name>/` and listed by hand on `src/pages/projects/index.njk` (`/projects/`). Their document images (`src/assets/images/projects/*.webp`) are real library output rendered to WebP and are committed, unlike the generated images above.

**Posts**: `src/posts/<slug>.md`, file name = URL slug and image slug. Front matter: `layout: post`, `category`, `title`, `author`, `authorRole`, `date`, optional `updated`, `excerpt`, optional `series` + `seriesOrder` (positive integer), optional `image`/`ogImage`. `post.njk` renders a series box and series prev/next pager when at least two posts share a `series`, or chronological prev/next links otherwise. `src/posts/posts.11tydata.js` computes `readingTime` (never set it by hand) and `articleWordCount` from the raw markdown (front matter and code stripped) for JSON-LD, because `content` in the layout includes the whole rendered page.

**Comments**: `post.njk` ends with a giscus section (GitHub Discussions on this repo; IDs in `src/_data/site.json`). `site.js` loads it only when the reader scrolls near it and keeps its theme in step. `comments: false` in a post's front matter turns it off.

**Layouts**: every page uses `base.njk` (posts via `post.njk`, which extends it). `base.njk` includes `head-seo.njk` for the shared `<head>` (canonical, OG/Twitter, JSON-LD for Person, BlogPosting/WebPage, WebSite, BreadcrumbList, GA from `src/_data/site.json`) and owns the nav and footer; it loads highlight.js only when a page sets `highlightCode` (posts do). Pages render inside base's `<main>`, so never add another `<main>`. Inner pages open with a `<header class="page-head">` (decoration from `page-head-bg.njk`) followed by `<section class="section">` blocks. Shared partials: `post-card.njk` (article card; set `cardClass`, `cardBadge`, `cardEager`, `cardHeading` before including), `blog-filter-bar.njk` (topic chips), `cta.njk` (closing "Get in touch" panel; set `ctaTitle`, `ctaText`, `ctaUrl`, `ctaLabel` before including), `connect-links.njk`. New pages should follow the same pattern. Discovery outputs are templates at `src/` root: `feed.njk`, `sitemap.njk`, `robots.njk`, `llms.njk`. Static files (`src/assets`, `CNAME`, `humans.txt`, `manifest.json`, `browserconfig.xml`) are passthrough-copied.

**Styling and scripts**: one stylesheet, `src/assets/css/site.css` — tokens first (light in `:root`, dark in `[data-theme="dark"]`), then components; use tokens, not raw values. Spacing rhythm: `.section` gives each block `--space-section` padding, back-to-back sections share one gap, a `.hero`/`.page-head` followed by a section gets a small top-up instead of a full gap, and the last section before the footer drops its bottom padding. Long text sits in `.prose` (46rem measure, used by legal pages); blog posts use `.prose--wide` for full-width content with narrower centered code windows. Markdown tables are wrapped in a scrolling `.table-wrap` by a markdown-it rule in `.eleventy.js`, and article code blocks follow the theme (light or dark). A second rule gives every h2/h3 an id and a hover link, which the article contents list reuses. `@media print` at the end of the stylesheet prints articles as plain dark-on-white text. Motion is deliberately light: CSS only, a one-time fade on headers and hover transitions — no looping, scroll-driven or JavaScript animation. `src/assets/js/site.js` handles the theme toggle, mobile menu, `[data-copy]` copy buttons, blog search/pagination, contact form validation, article code windows, giscus comments, highlight.js and Mermaid. `data-theme` is set on `<html>` by an inline script in `head-seo.njk` before first paint to avoid a flash; `site.js` persists the choice in `localStorage`.

## Notes

- `.github/copilot-instructions.md`, `README.md`, `ELEVENTY_SETUP.md` and `.github/DEPLOYMENT.md` describe the same project; keep them in step with this file when the architecture changes.
- `.eleventyignore` excludes `README.md` from the build; other root `.md` files are outside `src/` and never built.
