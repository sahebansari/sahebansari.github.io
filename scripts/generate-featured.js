/**
 * Generates per-post featured cover images (1600×900 PNG).
 *
 *   - featured/<post-slug>.png → one branded cover per blog post
 *
 * Covers intentionally omit the post title (the article header already shows
 * it, and card thumbnails are too small for title text): brand chip, category
 * pill, site tagline, and a deterministic chart motif derived from the slug,
 * so every post gets a distinct, on-brand cover. Same approach as the OG
 * cards (scripts/generate-og.js): SVG rasterised with resvg using the bundled
 * Inter fonts, run from the `eleventy.before` hook, nothing binary committed.
 * Standalone:
 *
 *   npm run featured        # writes into _site/assets/images/featured
 *
 * Requires: @resvg/resvg-js, gray-matter (build dependencies).
 */

const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');
const { Resvg } = require('@resvg/resvg-js');

const POSTS_DIR = path.join(__dirname, '..', 'src', 'posts');
const FONT_DIR = path.join(__dirname, 'fonts');

// Bundled Inter (SIL OFL 1.1) — same as generate-og.js / generate-banner.js.
const FONT_FILES = [
  path.join(FONT_DIR, 'Inter-Regular.ttf'),
  path.join(FONT_DIR, 'Inter-SemiBold.ttf'),
  path.join(FONT_DIR, 'Inter-Bold.ttf'),
];

const W = 1600;
const H = 900;

// Category → accent colour. Unknown categories fall back to the brand blue.
const ACCENTS = {
  '.net': '#818cf8',
  'asp.net': '#38bdf8',
  'programming': '#22d3ee',
  'accessibility': '#f472b6',
  'ai': '#a78bfa',
  'performance': '#fbbf24',
  'design system': '#2dd4bf',
  'career': '#fb7185',
  'blogging': '#4ade80',
  'tools & technology': '#60a5fa',
  'technology': '#60a5fa',
};
const accentFor = (category) => ACCENTS[String(category || '').trim().toLowerCase()] || '#1a96ff';

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** FNV-1a seeded PRNG so each slug gets a stable, distinct motif. */
function seeded(slug) {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return function () {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function logoMark(x, y, size) {
  const r = 0.22 * size;
  const fs2 = 0.42 * size;
  return `
  <rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${r}" fill="url(#mark)"/>
  <text x="${x + size / 2}" y="${y + size / 2}" font-family="Inter" font-weight="700"
        font-size="${fs2}" fill="#ffffff" text-anchor="middle" dominant-baseline="central"
        letter-spacing="-1">SA</text>`;
}

/** Background: brand gradient, seeded glows, faint grid. */
function backdrop(rnd) {
  const gx = 80 + Math.round(rnd() * 200);
  const gy = 40 + Math.round(rnd() * 120);
  const grid = [];
  for (let x = 160; x < W; x += 160) grid.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#ffffff" stroke-opacity="0.045" stroke-width="1"/>`);
  for (let y = 150; y < H; y += 150) grid.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#ffffff" stroke-opacity="0.045" stroke-width="1"/>`);
  return `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#06264d"/>
      <stop offset="0.55" stop-color="#141033"/>
      <stop offset="1" stop-color="#2a0a52"/>
    </linearGradient>
    <radialGradient id="glowA" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#1a96ff" stop-opacity="0.5"/>
      <stop offset="1" stop-color="#1a96ff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#2dd4bf" stop-opacity="0.4"/>
      <stop offset="1" stop-color="#2dd4bf" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowC" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#a51aff" stop-opacity="0.45"/>
      <stop offset="1" stop-color="#a51aff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="mark" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1a96ff"/>
      <stop offset="1" stop-color="#a51aff"/>
    </linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#1a96ff"/>
      <stop offset="0.5" stop-color="#a51aff"/>
      <stop offset="1" stop-color="#2dd4bf"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <ellipse cx="${gx}" cy="${gy}" rx="560" ry="560" fill="url(#glowA)"/>
  <ellipse cx="${1450 + Math.round(rnd() * 100)}" cy="${780 + Math.round(rnd() * 120)}" rx="520" ry="520" fill="url(#glowB)"/>
  <ellipse cx="${1480 + Math.round(rnd() * 80)}" cy="${60 + Math.round(rnd() * 80)}" rx="380" ry="380" fill="url(#glowC)"/>
  ${grid.join('\n  ')}`;
}

/** Deterministic decorative chart line + dots, seeded per slug. */
function chartMotif(accent, rnd) {
  const pts = [];
  const n = 8;
  const x0 = 950;
  const x1 = 1520;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i * (x1 - x0)) / (n - 1);
    const y = 190 + Math.round(rnd() * 250) + i * 16;
    pts.push([x, y]);
  }
  const line = pts.map((p) => p.join(',')).join(' ');
  const faint = pts.map((p, i) => [p[0], p[1] + 40 + (i % 3) * 14].join(',')).join(' ');
  const dots = pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="9" fill="${accent}" stroke="#0b1020" stroke-width="3"/>`).join('\n  ');
  return `
  <polyline points="${faint}" fill="none" stroke="${accent}" stroke-opacity="0.22" stroke-width="4"/>
  <polyline points="${line}" fill="none" stroke="${accent}" stroke-opacity="0.9" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  ${dots}`;
}

function cover(category, slug) {
  const cat = String(category || 'Article').toUpperCase();
  const accent = accentFor(category);
  const rnd = seeded(slug);
  const badgeW = 56 + cat.length * 17;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  ${backdrop(rnd)}
  ${logoMark(96, 88, 84)}
  <text x="200" y="122" font-family="Inter" font-weight="700" font-size="36" fill="#ffffff">Saheb Ansari</text>
  <text x="200" y="160" font-family="Inter" font-size="24" fill="#9fb4e8">sahebansari.com</text>

  <rect x="96" y="250" width="${badgeW}" height="54" rx="27" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-opacity="0.55"/>
  <text x="${96 + badgeW / 2}" y="277" font-family="Inter" font-weight="700" font-size="26" fill="${accent}" text-anchor="middle" dominant-baseline="central" letter-spacing="2">${esc(cat)}</text>

  <text x="96" y="400" font-family="Inter" font-weight="600" font-size="40" fill="#d6e0f5">Practical .NET engineering, zero-dependency</text>
  <text x="96" y="452" font-family="Inter" font-weight="600" font-size="40" fill="#d6e0f5">libraries, and hard-won lessons.</text>

  ${chartMotif(accent, rnd)}

  <rect x="96" y="830" width="240" height="6" rx="3" fill="url(#bar)"/>
</svg>`;
}

function renderPng(svg) {
  const resvg = new Resvg(svg, {
    font: { loadSystemFonts: false, fontFiles: FONT_FILES, defaultFontFamily: 'Inter' },
    fitTo: { mode: 'width', value: W },
  });
  return resvg.render().asPng();
}

function upToDate(file, refMtimeMs) {
  try {
    return fs.statSync(file).mtimeMs >= refMtimeMs;
  } catch {
    return false;
  }
}

/**
 * Generate all featured covers into `outDir`.
 * @param {string} outDir  absolute path to write the PNGs into
 * @param {object} [opts]
 * @param {boolean} [opts.incremental] skip covers already newer than their source
 * @param {function} [opts.log] per-file logger
 * @returns {{written:number, skipped:number}}
 */
function generateFeaturedImages(outDir, { incremental = false, log = () => {} } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const scriptMtime = fs.statSync(__filename).mtimeMs;
  let written = 0;
  let skipped = 0;

  const files = fs.readdirSync(POSTS_DIR).filter((f) => f.endsWith('.md'));
  const valid = new Set();
  for (const file of files) {
    const slug = file.replace(/\.md$/, '');
    valid.add(`${slug}.png`);
    const outPath = path.join(outDir, `${slug}.png`);
    const srcPath = path.join(POSTS_DIR, file);
    const ref = Math.max(fs.statSync(srcPath).mtimeMs, scriptMtime);
    if (incremental && upToDate(outPath, ref)) {
      skipped++;
      continue;
    }
    const { data } = matter(fs.readFileSync(srcPath, 'utf8'));
    fs.writeFileSync(outPath, renderPng(cover(data.category, slug)));
    written++;
    log(`✓ featured/${slug}.png`);
  }

  // Prune orphans (posts that were deleted/renamed)
  for (const f of fs.readdirSync(outDir)) {
    if (f.endsWith('.png') && !valid.has(f)) {
      fs.unlinkSync(path.join(outDir, f));
      log(`✗ removed orphan featured/${f}`);
    }
  }

  return { written, skipped };
}

module.exports = { generateFeaturedImages };

// CLI: `node scripts/generate-featured.js [outDir]`
if (require.main === module) {
  const outDir = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.join(__dirname, '..', '_site', 'assets', 'images', 'featured');
  const { written, skipped } = generateFeaturedImages(outDir, { incremental: false, log: console.log });
  console.log(`\nGenerated ${written} featured cover(s) (${skipped} skipped) in ${outDir}`);
}
