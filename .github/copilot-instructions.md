<!-- This file provides workspace-specific custom instructions to Copilot -->

## Project Overview

sahebansari.com - Saheb Ansari's personal technical blog. Built with Eleventy 3
(static site generator), Nunjucks templates, and Markdown posts. Styling is a
hand-written CSS design system in one file (no Tailwind, no CSS framework, no
bundler). Deployed to GitHub Pages via GitHub Actions on every
push to main. Custom domain: sahebansari.com (src/CNAME).

## Technical Stack

- **Generator**: Eleventy 3 (@11ty/eleventy), configured in .eleventy.js
- **Templating**: Nunjucks (.njk); Markdown posts render through Nunjucks
- **Styling**: hand-written CSS in src/assets/css/site.css - tokens first
  (light in :root, dark in [data-theme="dark"]), then components. Geist and
  Geist Mono type; indigo/violet/pink/orange gradients.
- **JavaScript**: vanilla - src/assets/js/site.js (theme toggle, mobile menu,
  [data-copy] copy buttons, article code windows, highlight.js). Theme
  preference persists in localStorage. Motion is CSS only and light: no
  looping, scroll-driven or JavaScript animation.
- **Generated images**: three generators in scripts/ run from the
  eleventy.before hook, rasterizing SVG with @resvg/resvg-js and bundled Inter
  fonts, straight into _site/assets/images/: generate-og.js (1200x630 OG card
  per post + default), generate-featured.js (cover per post: WebP at
  four widths for pages via sharp, 1600x900 PNG for the sitemap),
  and generate-icons.js
  (Windows tiles + PWA icons from logo.svg). OG and featured are
  incremental (skipped when newer than the post and the script). Nothing
  binary is committed.
- **Analytics**: Google Analytics; ID lives in src/_data/site.json.
- **Hosting**: GitHub Pages via .github/workflows/pages.yml (Node 22,
  npm ci, npm run build, deploy _site/).

## Commands

- npm run start - dev server at http://localhost:8080
- npm run build - clean + build to _site/
- npm run check - validate _site/ (links, srcset, anchors, JSON-LD, feeds, topics, series)
- npm run watch - watch mode
- npm run og / featured / icons - run one image generator standalone
- npm run debug - build with Eleventy debug logging
- No unit tests or linters; verify with npm run build && npm run check (also enforced in .github/workflows/check.yml and pages.yml)

## File Structure

- src/index.njk - homepage
- src/pages/ - about, blog, contact, privacy, copyright (explicit permalinks),
  plus blog-category.njk and blog-topic.njk (paginated listing pages)
- src/pages/projects/ - case studies, served at /projects/<name>/
- src/posts/ - Markdown blog posts
- src/_includes/layouts/ - base.njk (nav/footer, every page), post.njk
- src/_includes/head-seo.njk - shared <head> (SEO, social, JSON-LD, theme bootstrap)
- src/_includes/post-card.njk - article card (cardClass, cardBadge, cardEager,
  cardHeading can be set before including)
- src/_includes/blog-filter-bar.njk - topic chips; page-head-bg.njk; connect-links.njk
- src/_data/site.json - site data (GA ID)
- src/_data/libraries.json - current TerraPDF / TerraFluent versions (never
  hardcode them in templates)
- src/_data/topics.json - curated topics, each listing post file slugs
- src/assets/ - css/, js/, images/
- src/sitemap.njk, robots.njk, llms.njk, feed.njk - SEO/discovery output
- scripts/ - image generators + bundled fonts
- _site/ - generated output (gitignored)

## Customization Guidelines

### Adding a blog post
1. Create src/posts/<slug>.md with front matter: layout: post, category,
   title, author, authorRole, date, optional updated, image,
   excerpt.
   The file name is the URL slug and the generated image name.
2. Posts join the posts collection (newest first) and render through post.njk;
   the OG card and featured cover generate automatically at build time
   (front matter image / ogImage override them).
3. The post appears under /blog/category/<slug>/ from its category. To list it
   under a topic (/blog/topic/<slug>/), add its file slug to
   src/_data/topics.json.

### Styling
- Everything goes in site.css; use its tokens, not raw values.
- Pages render inside base.njk's <main> (never add another). Inner pages start
  with <header class="page-head"> and continue in <section class="section">
  blocks; long text goes in .prose (46rem measure); blog posts use
  .prose--wide for full-width content, with narrower centered code windows.
  Markdown tables are wrapped in a scrolling .table-wrap by a markdown-it
  rule in .eleventy.js.
- Dark mode works off the data-theme attribute on <html>, set by an inline
  script in head-seo.njk before first paint (no flash); site.js syncs the
  toggle and persists the choice.

### SEO
- base.njk (via head-seo.njk) emits canonical URLs, Open Graph/Twitter cards, and JSON-LD
  (Person, BlogPosting/WebPage, WebSite, BreadcrumbList). Keep new pages
  consistent with that pattern.

## Important Notes

- No CSS framework, bundler, or runtime dependencies - the site is
  intentionally plain HTML/CSS/vanilla JS built by Eleventy only.
- Do not commit generated files (_site/, generated PNGs) - build artifacts.

## Development

- npm install once, then npm start.
- On Windows PowerShell, if script execution blocks npm, use npm.cmd run build.
