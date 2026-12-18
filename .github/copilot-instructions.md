<!-- This file provides workspace-specific custom instructions to Copilot -->

## Project Overview

sahebansari.com - Saheb Ansari's personal technical blog. Built with Eleventy 3
(static site generator), Nunjucks templates, and Markdown posts. Styling is a
custom Fluent 2-inspired design system written in plain CSS (no Tailwind, no CSS
framework, no bundler). Deployed to GitHub Pages via GitHub Actions on every
push to main. Custom domain: sahebansari.com (src/CNAME).

## Technical Stack

- **Generator**: Eleventy 3 (@11ty/eleventy), configured in .eleventy.js
- **Templating**: Nunjucks (.njk); Markdown posts render through Nunjucks
- **Styling**: hand-written CSS - src/assets/css/fluent2-tokens.css (tokens,
  components, forms, dark mode) + src/assets/css/style.css (page layouts).
  A few Tailwind-style utility classes (.flex, .items-center, .gap-*) are
  defined locally in the tokens file.
- **JavaScript**: vanilla - src/assets/js/theme.js (theme toggle, navbar
  scroll state). Theme preference persists in localStorage.
- **Generated images**: four generators in scripts/ run from the
  eleventy.before hook, rasterizing SVG with @resvg/resvg-js and bundled Inter
  fonts, straight into _site/assets/images/: generate-og.js (1200x630 OG card
  per post + default), generate-featured.js (1600x900 cover per post),
  generate-banner.js (homepage TerraFluent banner) and generate-icons.js
  (Windows tiles + PWA icons from logo.svg). OG, featured and banner are
  incremental (skipped when newer than the post and the script). Nothing
  binary is committed.
- **Analytics**: Google Analytics; ID lives in src/_data/site.json.
- **Hosting**: GitHub Pages via .github/workflows/pages.yml (Node 22,
  npm ci, npm run build, deploy _site/).

## Commands

- npm run start - dev server at http://localhost:8080
- npm run build - clean + build to _site/
- npm run watch - watch mode
- npm run og / banner / featured / icons - run one image generator standalone
- npm run debug - build with Eleventy debug logging
- No tests or linters; verify with npm run build

## File Structure

- src/index.njk - homepage
- src/pages/ - about, blog, contact, privacy, copyright (explicit permalinks),
  plus blog-category.njk and blog-topic.njk (paginated listing pages)
- src/posts/ - Markdown blog posts
- src/_includes/layouts/ - base.njk (head/SEO/nav/footer), post.njk
- src/_includes/post-card.njk - reusable post card
- src/_data/site.json - site data (GA ID)
- src/_data/topics.json - curated topics, each listing post file slugs
- src/assets/ - css/, js/, images/
- src/sitemap.njk, robots.njk, llms.njk, feed.njk - SEO/discovery output
- scripts/ - image generators + bundled fonts
- _site/ - generated output (gitignored)

## Customization Guidelines

### Adding a blog post
1. Create src/posts/<slug>.md with front matter: layout: post, category,
   title, author, authorRole, date, optional updated, image, readingTime,
   excerpt.
   The file name is the URL slug and the generated image name.
2. Posts join the posts collection (newest first) and render through post.njk;
   the OG card and featured cover generate automatically at build time
   (front matter image / ogImage override them).
3. The post appears under /blog/category/<slug>/ from its category. To list it
   under a topic (/blog/topic/<slug>/), add its file slug to
   src/_data/topics.json.

### Styling
- Tokens/components go in fluent2-tokens.css; page layout goes in style.css.
- Dark mode works off the data-theme attribute on <html>, set by an inline
  script in base.njk's <head> before first paint (no flash); theme.js syncs
  the toggle and persists the choice.

### SEO
- base.njk emits canonical URLs, Open Graph/Twitter cards, and JSON-LD
  (Person, BlogPosting/WebPage, WebSite, BreadcrumbList). Keep new pages
  consistent with that pattern.

## Important Notes

- No CSS framework, bundler, or runtime dependencies - the site is
  intentionally plain HTML/CSS/vanilla JS built by Eleventy only.
- Do not commit generated files (_site/, generated PNGs) - build artifacts.

## Development

- npm install once, then npm start.
- On Windows PowerShell, if script execution blocks npm, use npm.cmd run build.
