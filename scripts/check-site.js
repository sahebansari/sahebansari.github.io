/**
 * Automated post-build checks for _site/ and content metadata.
 *
 * Run after `npm run build`:
 *   npm run check
 *
 * Uses only Node built-ins and gray-matter (an existing project dependency).
 */

const fs = require("fs");
const path = require("path");
const matter = require("gray-matter");

const ROOT = path.join(__dirname, "..");
const SRC_DIR = path.join(ROOT, "src");
const SITE_DIR = path.join(ROOT, "_site");
const POSTS_DIR = path.join(SRC_DIR, "posts");
const TOPICS_FILE = path.join(SRC_DIR, "_data", "topics.json");

const errors = [];
const fail = (scope, message) => errors.push(`[${scope}] ${message}`);

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

if (!fs.existsSync(SITE_DIR)) {
  console.error("Missing _site/ directory. Run `npm run build` first.");
  process.exit(1);
}

// ── 1. Posts, topics & series metadata ──────────────────────────────────────
const postFiles = fs.readdirSync(POSTS_DIR).filter((f) => f.endsWith(".md")).sort();
const postSlugs = new Set(postFiles.map((f) => f.replace(/\.md$/, "")));
const topics = JSON.parse(fs.readFileSync(TOPICS_FILE, "utf8")).topics;
const topicSlugs = new Set(topics.flatMap((t) => t.posts));

for (const slug of postSlugs) {
  if (!topicSlugs.has(slug)) {
    fail("topics", `Post "${slug}" is not listed in src/_data/topics.json`);
  }
}
for (const slug of topicSlugs) {
  if (!postSlugs.has(slug)) {
    fail("topics", `Topic slug "${slug}" in src/_data/topics.json has no matching post file`);
  }
}

const seriesOrders = new Map();
for (const file of postFiles) {
  const slug = file.replace(/\.md$/, "");
  const { data } = matter(fs.readFileSync(path.join(POSTS_DIR, file), "utf8"));
  if (data.series !== undefined) {
    if (typeof data.series !== "string" || !data.series.trim()) {
      fail("series", `${slug}: "series" must be a non-empty string`);
      continue;
    }
    if (typeof data.seriesOrder !== "number" || !Number.isInteger(data.seriesOrder) || data.seriesOrder < 1) {
      fail("series", `${slug}: "seriesOrder" must be a positive integer when "series" is set`);
      continue;
    }
    const key = data.series.trim();
    if (!seriesOrders.has(key)) seriesOrders.set(key, new Map());
    const orders = seriesOrders.get(key);
    if (orders.has(data.seriesOrder)) {
      fail("series", `Series "${key}" has duplicate seriesOrder ${data.seriesOrder} (${orders.get(data.seriesOrder)} and ${slug})`);
    } else {
      orders.set(data.seriesOrder, slug);
    }
  }
}

// ── 2. Built HTML files ─────────────────────────────────────────────────────
const allFiles = walk(SITE_DIR);
const relSet = new Set(allFiles.map((f) => "/" + path.relative(SITE_DIR, f).replace(/\\/g, "/")));
const htmlFiles = allFiles.filter((f) => f.endsWith(".html"));

for (const file of htmlFiles) {
  const html = fs.readFileSync(file, "utf8");
  const page = path.relative(SITE_DIR, file).replace(/\\/g, "/");
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<pre[\s\S]*?<\/pre>/gi, "");

  // Exactly one <main> and one <h1>
  const mains = (cleaned.match(/<main\b/gi) || []).length;
  if (mains !== 1) fail(page, `Expected 1 <main>, found ${mains}`);
  const h1s = (cleaned.match(/<h1\b/gi) || []).length;
  if (h1s !== 1) fail(page, `Expected 1 <h1>, found ${h1s}`);

  // Internal href/src targets exist
  for (const match of cleaned.matchAll(/\b(?:href|src)=["']([^"'#?]+)/gi)) {
    const url = match[1];
    if (!url.startsWith("/") || url.startsWith("//")) continue;
    const candidates = [url, url.replace(/\/$/, "") + "/index.html", url + "/index.html", url + ".html"];
    if (!candidates.some((c) => relSet.has(c))) {
      fail(page, `Broken internal reference: ${url}`);
    }
  }

  // srcset entries exist
  for (const match of cleaned.matchAll(/\bsrcset=["']([^"']+)/gi)) {
    for (const part of match[1].split(",")) {
      const url = part.trim().split(/\s+/)[0];
      if (url && url.startsWith("/") && !relSet.has(url)) {
        fail(page, `Broken srcset reference: ${url}`);
      }
    }
  }

  // Duplicate IDs and broken same-page #fragments
  const ids = [...cleaned.matchAll(/\bid=["']([^"']+)["']/gi)].map((m) => m[1]);
  const idSet = new Set();
  const duplicateIds = new Set();
  for (const id of ids) {
    if (idSet.has(id)) duplicateIds.add(id);
    idSet.add(id);
  }
  if (duplicateIds.size) fail(page, `Duplicate id(s): ${[...duplicateIds].join(", ")}`);

  for (const match of cleaned.matchAll(/\bhref=["']#([^"']+)["']/gi)) {
    if (!idSet.has(match[1])) {
      fail(page, `Broken anchor link: #${match[1]}`);
    }
  }

  // Valid JSON-LD blocks
  for (const match of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      JSON.parse(match[1]);
    } catch (err) {
      fail(page, `Invalid JSON-LD: ${err.message}`);
    }
  }

  // Images have alt, width, height
  for (const match of cleaned.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    if (!/\balt=/.test(tag)) fail(page, `<img> missing alt: ${tag.slice(0, 80)}`);
    if (!/\bwidth=/.test(tag) || !/\bheight=/.test(tag)) {
      fail(page, `<img> missing width/height: ${tag.slice(0, 80)}`);
    }
  }

  // External target="_blank" links include rel="noopener"
  for (const match of cleaned.matchAll(/<a\b[^>]*target=["']_blank["'][^>]*>/gi)) {
    if (!/\brel=["'][^"']*noopener/i.test(match[0])) {
      fail(page, `target="_blank" missing rel="noopener": ${match[0].slice(0, 80)}`);
    }
  }

  // No unrendered Nunjucks syntax in body markup
  if (/\{\{|\{%/.test(cleaned)) {
    fail(page, "Unrendered Nunjucks syntax found in HTML");
  }
}

// ── 3. Feeds, sitemaps, JSON & icons ────────────────────────────────────────
const feedPath = path.join(SITE_DIR, "feed.xml");
if (!fs.existsSync(feedPath)) {
  fail("feed.xml", "Missing");
} else {
  const feed = fs.readFileSync(feedPath, "utf8");
  if (!feed.startsWith("<?xml")) fail("feed.xml", "Must start with <?xml declaration");
  const itemCount = (feed.match(/<item>/g) || []).length;
  if (itemCount !== postFiles.length) {
    fail("feed.xml", `Expected ${postFiles.length} <item> entries, found ${itemCount}`);
  }
  const encodedBlocks = feed.match(/<content:encoded>[\s\S]*?<\/content:encoded>/g) || [];
  if (encodedBlocks.length !== postFiles.length) {
    fail("feed.xml", `Expected ${postFiles.length} <content:encoded> blocks, found ${encodedBlocks.length}`);
  }
}

const sitemapPath = path.join(SITE_DIR, "sitemap.xml");
if (!fs.existsSync(sitemapPath)) {
  fail("sitemap.xml", "Missing");
} else {
  const sm = fs.readFileSync(sitemapPath, "utf8");
  if (!sm.startsWith("<?xml")) fail("sitemap.xml", "Must start with <?xml declaration");
  if (/&(?!amp;|lt;|gt;|quot;|apos;|#)/.test(sm)) fail("sitemap.xml", "Contains unescaped '&'");
  if (/\/blog\/category\//.test(sm)) fail("sitemap.xml", "Must not include noindex /blog/category/ URLs");
  if (/\/404\.html/.test(sm)) fail("sitemap.xml", "Must not include 404.html");
  for (const match of sm.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)) {
    const rel = match[1].replace("https://sahebansari.com", "");
    if (!relSet.has(rel)) fail("sitemap.xml", `Missing <image:loc> file: ${match[1]}`);
  }
}

for (const jsonName of ["search-index.json", "manifest.json"]) {
  const jsonPath = path.join(SITE_DIR, jsonName);
  if (!fs.existsSync(jsonPath)) {
    fail(jsonName, "Missing");
    continue;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    if (jsonName === "search-index.json" && parsed.length !== postFiles.length) {
      fail(jsonName, `Expected ${postFiles.length} entries, found ${parsed.length}`);
    }
    if (jsonName === "manifest.json") {
      for (const icon of parsed.icons || []) {
        if (!relSet.has(icon.src)) fail(jsonName, `Missing icon: ${icon.src}`);
      }
    }
  } catch (err) {
    fail(jsonName, `Invalid JSON: ${err.message}`);
  }
}

const browserconfigPath = path.join(SITE_DIR, "browserconfig.xml");
if (!fs.existsSync(browserconfigPath)) {
  fail("browserconfig.xml", "Missing");
} else {
  const bc = fs.readFileSync(browserconfigPath, "utf8");
  for (const match of bc.matchAll(/src="([^"]+)"/g)) {
    if (!relSet.has(match[1])) fail("browserconfig.xml", `Missing icon: ${match[1]}`);
  }
}

for (const txtName of ["robots.txt", "llms.txt"]) {
  const txtPath = path.join(SITE_DIR, txtName);
  if (!fs.existsSync(txtPath) || fs.statSync(txtPath).size === 0) {
    fail(txtName, "Missing or empty");
  }
}

// ── Report ──────────────────────────────────────────────────────────────────
if (errors.length) {
  console.error(`\nSite check failed with ${errors.length} issue(s):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(
  `[check] OK — ${htmlFiles.length} HTML pages, ${postFiles.length} posts, ${seriesOrders.size} series, feeds/sitemaps/JSON/icons valid.`
);
