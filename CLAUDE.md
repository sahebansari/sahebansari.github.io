# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Personal technical blog for sahebansari.com (Saheb Ansari, author of TerraPDF / TerraFluent). Eleventy 3 static site with Nunjucks templates, Markdown posts, and a hand-written Fluent 2-inspired CSS design system. Intentionally plain: no CSS framework, no bundler, no client-side framework — vanilla JS only. Deployed to GitHub Pages by `.github/workflows/pages.yml` on every push to `main` (Node 22, `npm ci`, `npm run build`, publish `_site/`). Custom domain via `src/CNAME`.

## Commands

```bash
npm start            # dev server at http://localhost:8080 (eleventy --serve)
npm run build        # delete _site/ then full build
npm run watch        # rebuild on change, no server
npm run debug        # build with DEBUG=Eleventy* logging
npm run og | banner | featured | icons   # run one image generator standalone into _site/assets/images
```

There are no tests or linters. Verify changes by running `npm run build` and inspecting `_site/`. On Windows PowerShell, if script execution blocks `npm`, use `npm.cmd run build`.

## Architecture

**Config lives entirely in `.eleventy.js`**: input `src/`, output `_site/`, layouts in `src/_includes/layouts/`. Markdown and HTML are preprocessed by Nunjucks, so `{{ }}`/`{% %}` in post bodies is interpreted (escape it in code samples with `{% raw %}`). Custom Nunjucks filters (`dateFilter`, `htmlDateString`, `rfc822`, `rfc3339`, `absoluteUrl`, `wordCount`, `stripHtml`, `truncate`, `json`, `urlencode`) are defined there; `absoluteUrl` hardcodes `https://sahebansari.com`.

**Generated images — nothing binary is committed.** An `eleventy.before` hook calls the four modules in `scripts/`, which build SVG strings and rasterize them to PNG with `@resvg/resvg-js` using the bundled Inter fonts in `scripts/fonts/` (so output is identical across OSes/CI). They write directly into `_site/assets/images/`:
- `og/<post-slug>.png` + `og/default.png` (1200×630 social cards, from post front matter via `gray-matter`)
- `featured/<post-slug>.png` (1600×900 post covers; orphans are deleted)
- homepage banner, and Windows tile / PWA icons derived from `src/assets/images/logo.svg`

OG/featured/banner are incremental: an image is skipped if newer than both its source post and the generator script, so editing a generator script regenerates everything it owns. Templates reference these paths by convention: `base.njk` uses `/assets/images/og/<fileSlug>.png` for posts (front matter `ogImage` overrides), and `post.njk` / `post-card.njk` use `/assets/images/featured/<fileSlug>.png` unless the post sets `image`. Because `_site/` is the generators' only output, `npm run clean` wipes them and the next build recreates them.

**Collections** (in `.eleventy.js`):
- `posts` — `src/posts/**/*.md`, newest first.
- `postsByCategory` — grouped by front matter `category` (default `"Article"`), slugified (`.NET` → `net`, `&` → `and`); paginated by `src/pages/blog-category.njk` into `/blog/category/<slug>/`.
- `postsByTopic` — curated from `src/_data/topics.json`, which lists post **file slugs** per topic; paginated by `src/pages/blog-topic.njk` into `/blog/topic/<slug>/`. A new post is not in any topic until added there; topics with no matching posts are dropped.
- `sitemap` — all pages minus feeds/assets; consumed by `src/sitemap.njk`.

**Posts**: `src/posts/<slug>.md`, file name = URL slug and image slug. Front matter: `layout: post`, `category`, `title`, `author`, `authorRole`, `date`, optional `updated`, `readingTime`, `excerpt`, optional `image`/`ogImage`. `src/posts/posts.11tydata.js` computes `articleWordCount` from the raw markdown (front matter and code stripped) for JSON-LD, because `content` in the layout includes the whole rendered page.

**Layouts**: `base.njk` owns `<head>` (canonical, OG/Twitter, JSON-LD for Person, BlogPosting/WebPage, WebSite, BreadcrumbList, GA from `src/_data/site.json`), nav, and footer; `post.njk` extends it. New pages should follow the same SEO pattern. Discovery outputs are templates at `src/` root: `feed.njk`, `sitemap.njk`, `robots.njk`, `llms.njk`. Static files (`src/assets`, `CNAME`, `humans.txt`, `manifest.json`, `browserconfig.xml`) are passthrough-copied.

**Theming**: `data-theme` is set on `<html>` (not `<body>`) by an inline script in `base.njk`'s `<head>` before first paint to avoid a flash; `src/assets/js/theme.js` then syncs toggle icons and persists the choice in `localStorage`. Design tokens, components, utilities and dark-mode overrides go in `src/assets/css/fluent2-tokens.css`; page-specific layout goes in `src/assets/css/style.css`.

## Notes

- `.github/copilot-instructions.md`, `README.md`, `ELEVENTY_SETUP.md` and `.github/DEPLOYMENT.md` describe the same project; keep them in step with this file when the architecture changes.
- `.eleventyignore` excludes `README.md` from the build; other root `.md` files are outside `src/` and never built.
