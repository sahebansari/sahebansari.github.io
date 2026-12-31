const path = require("path");
const { generateOgImages } = require("./scripts/generate-og.js");
const { generateFeaturedImages, coverSrcset } = require("./scripts/generate-featured.js");
const { generateIcons } = require("./scripts/generate-icons.js");

// URL-safe slug for category names (".NET" -> "net", "Tools & Technology"
// -> "tools-technology").
function slugify(value) {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/^\.+|\.+$/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const topicIcons = {
  document: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.8 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.8-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.8-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.8 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z" transform="translate(-1 -1) scale(.96)"/></svg>',
  blocks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4.5 7.5 7.5 4 7.5-4M12 12v9M8 5l8 4"/></svg>',
  palette: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.5-3.3 1.5 1.5 0 0 1 1.2-2.5H18a3 3 0 0 0 3-3c0-5.1-4-9.2-9-9.2Z"/><path d="M7.5 12h.01M9 7.5h.01M14 7.5h.01M17 11h.01"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 10-13h-7l1-7Z"/></svg>',
  pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16 5a2.1 2.1 0 0 1 3 3L8 19l-4 1Z"/><path d="m14 7 3 3"/></svg>',
  tools: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18l3 3 5.3-5.3a5 5 0 0 0 6.4-6.4l-3.1 3.1-3-3 3.1-3.1Z"/></svg>'
};

module.exports = function(eleventyConfig) {
  // Generate social share images (1200x630 PNG) into the output dir before each
  // build. Incremental (mtime-based) during --serve/--watch so rebuilds stay fast.
  eleventyConfig.on("eleventy.before", async ({ dir } = {}) => {
    const outputDir = (dir && dir.output) || "_site";
    const outDir = path.resolve(__dirname, outputDir, "assets/images/og");
    // Incremental is always safe: a cleaned (empty) output forces full regen,
    // and a changed post or generator script invalidates the affected images.
    const { written, skipped } = generateOgImages(outDir, { incremental: true });
    console.log(`[og] ${written} image(s) generated, ${skipped} up-to-date`);

    // Per-post featured covers, same incremental rules.
    const featDir = path.resolve(__dirname, outputDir, "assets/images/featured");
    const featured = await generateFeaturedImages(featDir, { incremental: true });
    console.log(`[featured] ${featured.written} image(s) generated, ${featured.skipped} up-to-date`);

    // Windows tiles + PWA icons (Windows tile icons are static, so they are
    // always rewritten rather than skipped).
    const icons = generateIcons(path.resolve(__dirname, outputDir, "assets/images"));
    console.log(`[icons] ${icons.written} icon(s) generated`);
  });

  // Current year for footer copyright
  eleventyConfig.addGlobalData("currentYear", () => new Date().getFullYear());

  // `srcset` of a post's generated WebP covers, from its file slug
  eleventyConfig.addFilter("coverSrcset", coverSrcset);

  // Copy assets to output
  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.addPassthroughCopy("src/CNAME");
  eleventyConfig.addPassthroughCopy("src/humans.txt");
  eleventyConfig.addPassthroughCopy("src/manifest.json");
  eleventyConfig.addPassthroughCopy("src/browserconfig.xml");

  // Wrap Markdown tables in a scrolling box: the table fills the article
  // width, and on small screens the wrapper scrolls instead of the page
  eleventyConfig.amendLibrary("md", (md) => {
    md.renderer.rules.table_open = () => '<div class="table-wrap">\n<table>\n';
    md.renderer.rules.table_close = () => '</table>\n</div>\n';

    const inlineIcons = {
      "✅": ["check", "Yes", '<path d="m5 12 4 4L19 6"/>'],
      "❌": ["cross", "No", '<path d="m18 6-12 12M6 6l12 12"/>'],
      "⚠️": ["warning", "Caution", '<path d="M12 3 2.8 19h18.4L12 3Z"/><path d="M12 9v4m0 3h.01"/>'],
      "🚀": ["launch", "Launch", '<path d="M5 19c2.2-.3 3.8-1.1 5-2.5M14 10l-4 4"/><path d="M14 3c3.5-.8 5.8-.4 7-1-.6 2-.2 5.5-1 8.5L13 17l-6-6 7-8Z"/><path d="M5 13c-2 .2-3 1.2-3 3 1.8 0 2.8-1 3-3Zm6 6c.2 2 1.2 3 3 3 0-1.8-1-2.8-3-3Z"/>'],
      "🌟": ["star", "Star", '<path d="m12 3 2.6 5.4 5.9.9-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.2 5.9-.9L12 3Z"/>'],
      "😊": ["smile", "Smile", '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>'],
      "🌐": ["globe", "Website", '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>'],
      "📄": ["document", "Document", '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>'],
      "🌍": ["globe", "Globe", '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>'],
      "📝": ["note", "Notes", '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m13 11 7-7 2 2-7 7-4 1 1-3Z"/>'],
      "📊": ["chart", "Chart", '<path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 6-7"/>'],
      "📜": ["scroll", "Release notes", '<path d="M5 3h14v18H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M7 7h8M7 11h10M7 15h7"/>'],
      "🖼️": ["image", "Showcase", '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/>'],
      "📦": ["package", "Package", '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 8 9 5 9-5M3 8v9l9 5 9-5V8M12 13v9"/>'],
      "📈": ["chart", "Chart", '<path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 6-7"/>']
    };
    // Give every h2/h3 a stable id in the HTML itself, with a link to it that
    // appears on hover. The article contents list uses the same ids.
    md.core.ruler.push("heading_ids", (state) => {
      const used = new Map();
      state.tokens.forEach((token, i) => {
        if (token.type !== "heading_open" || !/^h[23]$/.test(token.tag)) return;
        const text = state.tokens[i + 1].children
          .filter((child) => child.type === "text" || child.type === "code_inline")
          .map((child) => child.content)
          .join("");
        const base = text.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "section";
        const count = (used.get(base) || 0) + 1;
        used.set(base, count);
        const id = count === 1 ? base : `${base}-${count}`;
        token.attrSet("id", id);
        state.tokens[i + 2].meta = { id };
      });
    });
    md.renderer.rules.heading_close = (tokens, index) => {
      const { tag, meta } = tokens[index];
      const link = meta ? ` <a class="heading-link" href="#${meta.id}" aria-label="Link to this section"></a>` : "";
      return `${link}</${tag}>\n`;
    };

    const iconPattern = new RegExp("(" + Object.keys(inlineIcons).join("|") + ")", "g");
    md.renderer.rules.text = (tokens, index) =>
      tokens[index].content.split(iconPattern).map((part) => {
        const icon = Object.prototype.hasOwnProperty.call(inlineIcons, part)
          ? inlineIcons[part]
          : null;
        if (!icon) return md.utils.escapeHtml(part);
        return `<span class="content-icon content-icon--${icon[0]}" role="img" aria-label="${icon[1]}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon[2]}</svg></span>`;
      }).join("");
  });

  eleventyConfig.addNunjucksFilter("topicIcon", (name) => topicIcons[name] || "");
  
  // Add Nunjucks filters
  eleventyConfig.addNunjucksFilter("dateFilter", (date) => {
    return new Date(date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  });

  eleventyConfig.addNunjucksFilter("htmlDateString", (date) => {
    return new Date(date).toISOString().split('T')[0];
  });

  // Strip HTML tags filter
  eleventyConfig.addNunjucksFilter("stripHtml", (str) => {
    if (!str) return '';
    return str.replace(/<[^>]*>/g, '');
  });

  // Truncate filter for ellipsifying long text
  eleventyConfig.addNunjucksFilter("truncate", (str, length = 50) => {
    if (!str) return '';
    if (str.length <= length) return str;
    return str.substring(0, length).trim() + '...';
  });

  // Real word count. The JSON-LD previously used `| length` on the rendered
  // string, which reports characters, not words.
  eleventyConfig.addNunjucksFilter("wordCount", (str) => {
    if (!str) return 0;
    const words = String(str).replace(/<[^>]*>/g, " ").trim().match(/\S+/g);
    return words ? words.length : 0;
  });

  // Feed date formats.
  eleventyConfig.addNunjucksFilter("rfc822", (date) => new Date(date).toUTCString());
  eleventyConfig.addNunjucksFilter("rfc3339", (date) => new Date(date).toISOString());

  eleventyConfig.addNunjucksFilter("absoluteUrl", (url) => {
    if (!url) return '';
    if (/^https?:\/\//i.test(url)) return url;
    return `https://sahebansari.com${url.startsWith('/') ? '' : '/'}${url}`;
  });

  // For JSON inside <script> tags; use as `| json | safe`. Escaping "<" keeps
  // the result valid JSON and stops a value from closing the script early.
  eleventyConfig.addNunjucksFilter("json", (value) => {
    return JSON.stringify(value === undefined ? null : value, null, 2).replace(/</g, "\\u003c");
  });

  // Section headings of a rendered article, for its contents list
  eleventyConfig.addNunjucksFilter("tocItems", (html) =>
    Array.from(String(html || "").matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g), ([, id, inner]) => ({
      id,
      label: inner.replace(/<a class="heading-link"[\s\S]*$/, "").replace(/<[^>]*>/g, "").trim(),
    }))
  );

  // URL encode filter for social sharing
  eleventyConfig.addNunjucksFilter("urlencode", (str) => {
    if (!str) return '';
    return encodeURIComponent(str);
  });

  // Same slug the category pages use, so templates can link to
  // /blog/category/<slug>/ from a post's category name.
  eleventyConfig.addNunjucksFilter("slugify", (value) => slugify(value));

  // Posts from the same curated topic come first, then the same category,
  // followed by the newest of the rest. Never includes the current post.
  eleventyConfig.addNunjucksFilter("relatedPosts", (posts, url, category, topics, fileSlug, count = 3) => {
    const others = (posts || []).filter((p) => p.url !== url);
    const topicPosts = (topics || [])
      .filter((topic) => topic.posts.some((post) => post.fileSlug === fileSlug))
      .reduce((related, topic) => related.concat(topic.posts), []);
    const topical = Array.from(new Map(
      topicPosts
        .filter((post) => post.url !== url)
        .map((post) => [post.url, post])
    ).values())
      .sort((a, b) => new Date(b.data.date) - new Date(a.data.date));
    const same = others.filter((post) =>
      (post.data.category || "Article") === (category || "Article") && !topical.includes(post)
    );
    const rest = others.filter((post) => !topical.includes(post) && !same.includes(post));
    return topical.concat(same, rest).slice(0, count);
  });

  eleventyConfig.addNunjucksFilter("topicForPost", (topics, fileSlug) =>
    (topics || []).find((topic) => topic.posts.some((post) => post.fileSlug === fileSlug))
  );

  // Ordered series metadata for posts sharing a front-matter `series` name.
  eleventyConfig.addNunjucksFilter("seriesForPost", (posts, seriesName, currentUrl) => {
    if (!seriesName) return null;
    const key = String(seriesName).trim();
    const items = (posts || [])
      .filter((p) => p.data.series && String(p.data.series).trim() === key)
      .sort((a, b) => (a.data.seriesOrder || 0) - (b.data.seriesOrder || 0) || new Date(a.data.date) - new Date(b.data.date));
    const index = items.findIndex((p) => p.url === currentUrl);
    if (index === -1 || items.length < 2) return null;
    return {
      name: key,
      items,
      index,
      total: items.length,
      prev: index > 0 ? items[index - 1] : null,
      next: index < items.length - 1 ? items[index + 1] : null,
    };
  });

  // Chronological previous (older) and next (newer) posts from newest-first `posts`.
  eleventyConfig.addNunjucksFilter("adjacentPosts", (posts, currentUrl) => {
    const list = posts || [];
    const index = list.findIndex((p) => p.url === currentUrl);
    if (index === -1) return { prev: null, next: null };
    return {
      prev: index < list.length - 1 ? list[index + 1] : null,
      next: index > 0 ? list[index - 1] : null,
    };
  });

  eleventyConfig.addCollection("posts", function(collection) {
    return collection
      .getFilteredByGlob("src/posts/**/*.md")
      .sort((a, b) => new Date(b.data.date) - new Date(a.data.date)); // descending: newest first
  });

  // Category and topic views for the blog. Each entry carries the posts
  // that belong to it, so the pages can be generated with pagination.
  eleventyConfig.addCollection("postsByCategory", function(collectionApi) {
    const posts = collectionApi.getFilteredByGlob("src/posts/*.md");
    const groups = new Map();
    for (const post of posts) {
      const category = post.data.category || "Article";
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(post);
    }
    return Array.from(groups.entries())
      .map(([name, items]) => ({
        name,
        slug: slugify(name),
        count: items.length,
        posts: items.sort((a, b) => new Date(b.data.date) - new Date(a.data.date)),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  eleventyConfig.addCollection("postsByTopic", function(collectionApi) {
    const posts = collectionApi.getFilteredByGlob("src/posts/*.md");
    const bySlug = new Map(posts.map((p) => [p.fileSlug, p]));
    const topics = require("./src/_data/topics.json").topics;
    return topics
      .map((topic) => ({
        ...topic,
        posts: topic.posts.map((slug) => bySlug.get(slug)).filter(Boolean),
      }))
      .filter((topic) => topic.posts.length > 0);
  });

  eleventyConfig.addCollection("sitemap", function(collection) {
    return collection
      .getAll()
      .filter((item) => {
        if (!item.url) return false;
        if (String(item.data.noindex).toLowerCase() === "true") return false;
        const url = item.url;
        // Exclude XML, TXT feeds, asset paths, special files
        if (url.endsWith(".xml") || url.endsWith(".txt")) return false;
        if (url.startsWith("/assets/") || url.startsWith("/css/") || url.startsWith("/js/") || url.includes("/images/")) return false;
        if (url === "/humans.txt" || url === "/robots.txt" || url === "/manifest.json" || url === "/browserconfig.xml") return false;
        return true;
      });
  });

  return {
    dir: {
      input: "src",
      output: "_site",
      includes: "_includes",
      layouts: "_includes/layouts"
    },
    templateFormats: ["njk", "html", "md"],
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
    passthroughFileCopy: true
  };
};
