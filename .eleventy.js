const path = require("path");
const { generateOgImages } = require("./scripts/generate-og.js");
const { generateBannerImage } = require("./scripts/generate-banner.js");
const { generateFeaturedImages } = require("./scripts/generate-featured.js");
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

module.exports = function(eleventyConfig) {
  // Generate social share images (1200x630 PNG) into the output dir before each
  // build. Incremental (mtime-based) during --serve/--watch so rebuilds stay fast.
  eleventyConfig.on("eleventy.before", ({ dir } = {}) => {
    const outputDir = (dir && dir.output) || "_site";
    const outDir = path.resolve(__dirname, outputDir, "assets/images/og");
    // Incremental is always safe: a cleaned (empty) output forces full regen,
    // and a changed post or generator script invalidates the affected images.
    const { written, skipped } = generateOgImages(outDir, { incremental: true });
    console.log(`[og] ${written} image(s) generated, ${skipped} up-to-date`);

    // Homepage hero banner (TerraFluent suite), same incremental rules.
    const imgDir = path.resolve(__dirname, outputDir, "assets/images");
    const banner = generateBannerImage(imgDir, { incremental: true });
    console.log(`[banner] ${banner.written} image(s) generated, ${banner.skipped} up-to-date`);

    // Per-post featured covers, same incremental rules.
    const featDir = path.resolve(__dirname, outputDir, "assets/images/featured");
    const featured = generateFeaturedImages(featDir, { incremental: true });
    console.log(`[featured] ${featured.written} image(s) generated, ${featured.skipped} up-to-date`);

    // Windows tiles + PWA icons (Windows tile icons are static, so they are
    // always rewritten rather than skipped).
    const icons = generateIcons(imgDir);
    console.log(`[icons] ${icons.written} icon(s) generated`);
  });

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
  });
  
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

  eleventyConfig.addNunjucksFilter("json", (value) => {
    return JSON.stringify(value, null, 2);
  });

  // URL encode filter for social sharing
  eleventyConfig.addNunjucksFilter("urlencode", (str) => {
    if (!str) return '';
    return encodeURIComponent(str);
  });

  // Same slug the category pages use, so templates can link to
  // /blog/category/<slug>/ from a post's category name.
  eleventyConfig.addNunjucksFilter("slugify", (value) => slugify(value));

  // Posts to suggest after an article: others in the same category first,
  // then the newest of the rest. Never includes the current post.
  eleventyConfig.addNunjucksFilter("relatedPosts", (posts, url, category, count = 3) => {
    const others = (posts || []).filter((p) => p.url !== url);
    const same = others.filter((p) => (p.data.category || "Article") === (category || "Article"));
    const rest = others.filter((p) => !same.includes(p));
    return same.concat(rest).slice(0, count);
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
