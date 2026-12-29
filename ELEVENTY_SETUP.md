# Saheb Ansari Blog - Eleventy Setup Guide

Welcome to your new Eleventy-powered blog! This guide will help you understand the structure and how to work with it.

## 🚀 Quick Start

### Installation

```bash
npm install
```

### Development

```bash
npm start
```

Your site will be available at `http://localhost:8080`

### Production Build

```bash
npm run build
```

Output goes to the `_site` folder.

## 📁 Project Structure

```
sahebansari.com/
├── src/                          # Source directory
│   ├── _data/
│   │   ├── site.json             # Site data (Google Analytics ID)
│   │   ├── libraries.json        # Current TerraPDF / TerraFluent versions
│   │   └── topics.json           # Curated topics -> post file slugs
│   ├── _includes/
│   │   ├── layouts/              # Reusable layouts (master pages)
│   │   │   ├── base.njk          # Base layout: head/SEO/nav/footer
│   │   │   └── post.njk          # Layout for blog posts (extends base)
│   │   ├── head-seo.njk          # Shared <head>: SEO, social, JSON-LD
│   │   ├── post-card.njk         # Article card (home, blog, listings)
│   │   ├── blog-filter-bar.njk   # Category / topic filter chips
│   │   ├── page-head-bg.njk      # Page header decoration
│   │   └── connect-links.njk     # Contact link tiles (About, Contact)
│   ├── assets/                   # Static assets (CSS, JS, images)
│   │   ├── css/
│   │   │   └── site.css          # The whole design system (tokens, components, themes)
│   │   ├── js/
│   │   │   └── site.js           # Theme toggle, menu, copy buttons, code windows
│   │   └── images/               # Logo, favicon (generated images are built into _site)
│   ├── posts/                    # Blog posts (Markdown, newest first)
│   ├── pages/                    # Standalone pages
│   │   ├── about.njk
│   │   ├── blog.njk
│   │   ├── contact.njk
│   │   ├── privacy.njk
│   │   ├── copyright.njk
│   │   ├── projects/             # Case studies, /projects/<name>/
│   │   ├── blog-category.njk     # /blog/category/<slug>/ (paginated)
│   │   └── blog-topic.njk        # /blog/topic/<slug>/ (paginated)
│   ├── index.njk                 # Homepage
│   ├── sitemap.njk               # Generates /sitemap.xml
│   ├── robots.njk                # Generates /robots.txt
│   ├── llms.njk                  # Generates /llms.txt
│   ├── feed.njk                  # Generates /feed.xml (RSS)
│   ├── manifest.json
│   ├── browserconfig.xml
│   ├── humans.txt
│   └── CNAME                     # Custom domain for GitHub Pages
├── scripts/                      # Build-time image generators + bundled fonts
│   ├── generate-og.js            # 1200x630 OG card per post
│   ├── generate-featured.js      # post covers (WebP sizes + PNG)
│   ├── generate-banner.js        # Homepage TerraFluent banner
│   ├── generate-icons.js         # Windows tiles + PWA icons from logo.svg
│   └── fonts/                    # Inter (OFL) for generated images
├── _site/                        # Generated site (output folder, gitignored)
├── .eleventy.js                  # Eleventy configuration, filters, collections
├── .eleventyignore               # Files to ignore
├── package.json                  # npm scripts and dependencies
└── README.md                     # Main documentation
```

## 🎨 Layout System (Master & Child Pages)

### Master Layout: `base.njk`

The base layout contains:
- Navigation (with active link detection)
- Common head meta tags
- Theme toggle button
- Footer with links
- Script includes

All pages inherit from this layout.

### Child Layouts

#### Post Layout: `post.njk`

Extends the base layout and adds:
- Article header with gradient background
- Featured image section
- Article content area
- Share buttons
- Back to posts link

**Usage:**

Create a markdown file in `src/posts/`:

```markdown
---
layout: post
title: "My Blog Post"
category: "Web Development"
author: "Your Name"
date: 2026-04-20
readingTime: "5 min read"
---

# My Blog Post Content

Your content in Markdown...
```

#### Page Layout: `base.njk`

Regular pages (like About) use the base layout directly:

```nunjucks
---
layout: base
title: "About - Saheb Ansari"
pageType: about
---

<!-- Your page content here -->
```

## ✍️ Creating New Content

### Create a New Blog Post

1. Create a new file in `src/posts/` with a descriptive name:
   ```bash
   src/posts/my-awesome-post.md
   ```

2. Add frontmatter with metadata:
   ```markdown
   ---
   layout: post
   title: "My Awesome Post"
   category: "Web Development"
   author: "Your Name"
   date: 2026-04-20
   readingTime: "5 min read"
   ---
   ```

3. Write your content in Markdown:
   ```markdown
   # Introduction

   Your content here...

   ## Section Title

   More content...

   ### Code Example

   \`\`\`javascript
   console.log("Hello, World!");
   \`\`\`
   ```

4. The post will automatically:
   - Use the `post.njk` layout
   - Appear on the homepage
   - Be sorted by date (newest first)
   - Have proper URL: `/posts/my-awesome-post/`

### Create a New Page

1. Create a file in `src/pages/`:
   ```bash
   src/pages/my-page.njk
   ```

2. Add layout and content:
   ```nunjucks
   ---
   layout: base
   title: "My Page - Saheb Ansari"
   ---

   <main class="fluent-posts-section">
       <div class="fluent-container">
           <h1>My Page Title</h1>
           <!-- Your content -->
       </div>
   </main>
   ```

3. Access at: `/pages/my-page/` - or set an explicit `permalink:` like the existing pages (e.g. `/about/`)

## 🏷️ Frontmatter Variables

### Post Frontmatter

```markdown
---
layout: post              # Use 'post' layout
title: "Post Title"       # (Required) Post title
category: "Category"      # (Optional) Category tag
author: "Author Name"     # (Optional) Author name
date: 2026-04-20         # (Required) Post date (affects sorting)
image: "url"             # (Optional) Override the generated featured cover
ogImage: "url"           # (Optional) Override the generated social card
readingTime: "5 min"     # (Optional) Estimated reading time
excerpt: "Summary"       # (Optional) Summary for listing
authorRole: "Role"       # (Optional) Author role shown under the name
updated: 2026-05-01      # (Optional) Last-updated date (overrides date in metadata)
---
```

### Page Frontmatter

```nunjucks
---
layout: base             # Use 'base' layout
title: "Page Title"      # (Required) Page title
pageType: "type"         # (Optional) For active nav links
description: "Meta"      # (Optional) Meta description
---
```

## 🎯 Available Filters

### dateFilter

Formats dates for display:

```nunjucks
{{ post.date | dateFilter }}
<!-- Output: April 20, 2026 -->
```

### htmlDateString

Formats dates for HTML date attributes:

```nunjucks
<time datetime="{{ post.date | htmlDateString }}">
```

Other filters defined in `.eleventy.js`: `stripHtml`, `truncate`, `wordCount`,
`rfc822`, `rfc3339`, `absoluteUrl`, `json`, `urlencode`.

## 🔄 Collections

### Posts Collection

The `posts` collection automatically includes all `.md` files in `src/posts/`:

```nunjucks
{% for post in collections.posts %}
    <h3>{{ post.data.title }}</h3>
    <time>{{ post.date | dateFilter }}</time>
{% endfor %}
```

Posts are sorted by date (newest first).

### Category and Topic Collections

- `postsByCategory` groups posts by `category` (default "Article") with a
  URL-safe slug (`.NET` -> `net`). `src/pages/blog-category.njk` paginates it
  into `/blog/category/<slug>/`.
- `postsByTopic` comes from `src/_data/topics.json`, where each topic lists
  post file slugs. `src/pages/blog-topic.njk` paginates it into
  `/blog/topic/<slug>/`. Add a new post's slug there to put it in a topic.

## 🖼️ Generated Images

Before each build, an `eleventy.before` hook runs the generators in `scripts/`
and writes PNGs into `_site/assets/images/`: social cards (`og/`), post covers
(`featured/`), the homepage banner, and Windows/PWA icons. They are named by
post file slug, and the layouts reference them by that convention. Nothing is
committed; `npm run clean` removes them and the next build recreates them.
Run one standalone with `npm run og`, `banner`, `featured` or `icons`.

## 🌗 Theme

`data-theme` lives on `<html>`. An inline script in `head-seo.njk`
(included by `base.njk`) sets it before first paint so there is no flash;
`src/assets/js/site.js` handles the toggle and saves the choice to
`localStorage`.

## 📦 Deployment

### GitHub Pages (current setup)

Deployment runs through GitHub Actions (`.github/workflows/pages.yml`):
every push to `main` runs `npm ci` + `npm run build` and publishes `_site/`.
The workflow self-enables Pages (source: GitHub Actions), so there is no
branch-source setting to configure. The custom domain `sahebansari.com`
comes from `src/CNAME`. See `.github/DEPLOYMENT.md` for details.

### Netlify

1. Connect your GitHub repository
2. Build command: `npm run build`
3. Publish directory: `_site`
4. Auto-deploys on push

### Traditional Hosting

```bash
npm run build
# Upload _site/ folder contents to your server
```

## 🔧 Customization

### Change Site Title/Branding

Edit `src/_includes/layouts/base.njk`:
- Update navigation brand
- Modify footer text
- Change social links

### Customize Styling

- Everything is in `assets/css/site.css`; use its tokens (`--space-*`, `--text-*`, colours) rather than raw values
- Add light-theme tokens to `:root` and their dark values to `[data-theme="dark"]`
- Keep motion light: CSS only, no looping, scroll-driven or JavaScript animation

### Add New Filters

Edit `.eleventy.js`:

```javascript
eleventyConfig.addNunjucksFilter("myFilter", (value) => {
  return value.toUpperCase();
});
```

Use in templates:

```nunjucks
{{ text | myFilter }}
```

## 📋 Managing Assets

### Copied Automatically

Everything in `src/assets/` is copied to `_site/assets/`:

```
src/assets/css/site.css  →  _site/assets/css/site.css
src/assets/js/site.js    →  _site/assets/js/site.js
```

### URL Paths

In templates, reference assets without `src/`:

```nunjucks
<link rel="stylesheet" href="/assets/css/site.css">
<script src="/assets/js/site.js"></script>
```

## 🆚 Master vs Child Pages Explained

### Master Page (`base.njk`)

- Contains common structure (nav, footer)
- Used by all pages
- Define Nunjucks blocks for content areas
- Passed to child layouts via `layout` frontmatter

### Child Pages

- Extend the master layout
- Override/fill specific sections
- Inherit navigation, footer, styling
- Example: `post.njk` extends `base.njk`

### Layout Chain

```
base.njk (master)
    ↓ (extended by)
post.njk (child)
    ↓ (used by)
my-post.md (content)
```

## 🆘 Troubleshooting

### Build Fails

```bash
# Clear cache and rebuild
npm run clean
npm run build
```

### Assets Not Loading

- Verify files are in `src/assets/`
- Check paths in templates (use `/assets/...`)
- Run `npm start` to test locally

### Posts Not Appearing

- Ensure file is in `src/posts/` with `.md` extension
- Check frontmatter syntax (YAML)
- Verify `layout: post` in frontmatter

## 📚 Resources

- [Eleventy Documentation](https://www.11ty.dev/)
- [Nunjucks Template Syntax](https://mozilla.github.io/nunjucks/templating.html)
- [Markdown Guide](https://www.markdownguide.org/)

## 🎉 You're Ready!

Your Eleventy blog is set up with:
- ✅ Master/child page templating system
- ✅ Automatic post collection
- ✅ Hand-written CSS design system
- ✅ Dark mode toggle
- ✅ GitHub Pages compatible

Start creating amazing content! 🚀
