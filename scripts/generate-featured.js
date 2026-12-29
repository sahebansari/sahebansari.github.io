/**
 * Generates per-post featured cover images.
 *
 *   - featured/<post-slug>-<width>.webp → what the pages show, one per width in
 *     WIDTHS so the browser downloads only the size it needs (`coverSrcset`)
 *   - featured/<post-slug>.png → the full 1600×900 cover, for the image sitemap
 *
 * Covers carry no text except the category pill: the article header and the
 * cards already show the title. All the art (orbit rings round the pill, a
 * combo chart, dots, sparkles and waves, seeded from the slug so every post
 * gets a distinct, on-brand cover) sits in the vertical middle band, which
 * stays visible in the 32:9 card crop and the 3:1 post header crop.
 * Same approach as the OG cards (scripts/generate-og.js): SVG rasterised
 * with resvg using the bundled Inter fonts, resized to WebP with sharp, run from the `eleventy.before`
 * hook, nothing binary committed.
 * Standalone:
 *
 *   npm run featured        # writes into _site/assets/images/featured
 *
 * Requires: @resvg/resvg-js, sharp, gray-matter (build dependencies).
 */

const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');
const { Resvg } = require('@resvg/resvg-js');
const sharp = require('sharp');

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

// WebP widths: phone cards up to full-width article covers on sharp screens.
const WIDTHS = [480, 800, 1200, 1600];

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

/** Background: a lighter brand gradient, soft sheen, seeded glows, faint grid. */
function backdrop(rnd) {
  const gx = 80 + Math.round(rnd() * 200);
  const gy = 40 + Math.round(rnd() * 120);
  const grid = [];
  for (let x = 160; x < W; x += 160) grid.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#ffffff" stroke-opacity="0.06" stroke-width="1"/>`);
  for (let y = 150; y < H; y += 150) grid.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#ffffff" stroke-opacity="0.06" stroke-width="1"/>`);
  return `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1c4b8f"/>
      <stop offset="0.5" stop-color="#2b2a78"/>
      <stop offset="1" stop-color="#55248e"/>
    </linearGradient>
    <radialGradient id="sheen" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.13"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowA" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#38bdf8" stop-opacity="0.45"/>
      <stop offset="1" stop-color="#38bdf8" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#2dd4bf" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#2dd4bf" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowC" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#e879f9" stop-opacity="0.4"/>
      <stop offset="1" stop-color="#e879f9" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <ellipse cx="${W / 2}" cy="${H / 2}" rx="900" ry="420" fill="url(#sheen)"/>
  <ellipse cx="${gx}" cy="${gy}" rx="560" ry="560" fill="url(#glowA)"/>
  <ellipse cx="${1450 + Math.round(rnd() * 100)}" cy="${780 + Math.round(rnd() * 120)}" rx="520" ry="520" fill="url(#glowB)"/>
  <ellipse cx="${1480 + Math.round(rnd() * 80)}" cy="${60 + Math.round(rnd() * 80)}" rx="380" ry="380" fill="url(#glowC)"/>
  ${grid.join('\n  ')}`;
}

/** Faint sweeping curves from bottom left to top right, behind everything. */
function waves(accent, rnd) {
  const out = [];
  for (let i = 0; i < 3; i++) {
    const y0 = 660 + i * 45 + Math.round(rnd() * 40);
    const y1 = 170 + i * 55 + Math.round(rnd() * 60);
    const c1 = y0 - 200 + Math.round(rnd() * 120);
    const c2 = y1 + 200 - Math.round(rnd() * 120);
    const hi = i === 1;
    out.push(`<path d="M -40 ${y0} C 520 ${c1}, 1040 ${c2}, 1640 ${y1}" fill="none" stroke="${hi ? accent : '#ffffff'}" stroke-opacity="${hi ? 0.28 : 0.1}" stroke-width="${hi ? 3 : 2}"/>`);
  }
  return out.join('\n  ');
}

/** Orbit rings around the category pill, with a glowing planet on each. */
function orbits(cx, cy, accent, rnd) {
  const out = [];
  // [radius, ring opacity, largest planet angle that stays in the middle band]
  const rings = [[170, 0.16, 70], [250, 0.11, 58], [330, 0.07, 38]];
  for (const [r, op] of rings) {
    out.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#ffffff" stroke-opacity="${op}" stroke-width="3"/>`);
  }
  out.push(`<circle cx="${cx}" cy="${cy}" r="210" fill="none" stroke="${accent}" stroke-opacity="0.5" stroke-width="4" stroke-dasharray="1 18" stroke-linecap="round"/>`);
  for (const [r, , maxDeg] of rings) {
    // Planets sit 25°+ off the horizontal so they never land on the pill;
    // the outer two stay above it, clear of the dot grid below
    const below = r === 170 && rnd() < 0.5;
    const deg = (25 + rnd() * (maxDeg - 25)) * (below ? 1 : -1);
    const a = (deg * Math.PI) / 180;
    const px = Math.round(cx + r * Math.cos(a));
    const py = Math.round(cy + r * Math.sin(a));
    out.push(`<circle cx="${px}" cy="${py}" r="24" fill="${accent}" fill-opacity="0.2"/>`);
    out.push(`<circle cx="${px}" cy="${py}" r="10" fill="${accent}"/>`);
    out.push(`<circle cx="${px}" cy="${py}" r="4" fill="#ffffff"/>`);
  }
  return out.join('\n  ');
}

/** A small grid of dots between the pill and the chart. */
function dotMatrix(rnd) {
  const out = [];
  const x0 = 600 + Math.round(rnd() * 40);
  const y0 = 588;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      const op = (0.12 + 0.3 * ((row + col) % 3) / 2).toFixed(2);
      out.push(`<circle cx="${x0 + col * 24}" cy="${y0 + row * 24}" r="4" fill="#ffffff" fill-opacity="${op}"/>`);
    }
  }
  return out.join('\n  ');
}

/** Four-point sparkles at a few seeded spots clear of the pill and chart. */
function sparkles(accent, rnd) {
  const spots = [[1010, 252], [1270, 258], [1560, 300], [1555, 640], [84, 286], [720, 450], [84, 620]];
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  return spots.slice(0, 4).map(([x, y], i) => {
    const s = 12 + Math.round(rnd() * 12);
    const k = s * 0.18;
    const d = `M ${x} ${y - s} C ${x + k} ${y - k} ${x + k} ${y - k} ${x + s} ${y} C ${x + k} ${y + k} ${x + k} ${y + k} ${x} ${y + s} C ${x - k} ${y + k} ${x - k} ${y + k} ${x - s} ${y} C ${x - k} ${y - k} ${x - k} ${y - k} ${x} ${y - s} Z`;
    return `<path d="${d}" fill="${i % 2 ? accent : '#ffffff'}" fill-opacity="${i % 2 ? 0.9 : 0.75}"/>`;
  }).join('\n  ');
}

/** Seeded combo chart: soft bars, a gradient area and the line with dots. */
function chartMotif(accent, rnd) {
  const n = 9;
  const x0 = 800;
  const x1 = 1500;
  const base = 632;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const x = Math.round(x0 + (i * (x1 - x0)) / (n - 1));
    const y = 312 + Math.round(rnd() * 190) + i * 6;
    pts.push([x, y]);
  }
  const line = pts.map((p) => p.join(',')).join(' ');
  const area = `${x0},${base} ${line} ${x1},${base}`;
  const bars = pts.map(([x, y]) => `<rect x="${x - 15}" y="${y + 28}" width="30" height="${base - y - 28}" rx="7" fill="${accent}" fill-opacity="0.16"/>`).join('\n  ');
  const dots = pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="10" fill="${accent}" stroke="#1d1f52" stroke-width="4"/>`).join('\n  ');
  return `
  <defs>
    <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.34"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
    </linearGradient>
  </defs>
  ${bars}
  <polygon points="${area}" fill="url(#area)"/>
  <line x1="${x0 - 50}" y1="${base}" x2="${x1 + 50}" y2="${base}" stroke="#ffffff" stroke-opacity="0.22" stroke-width="2"/>
  <polyline points="${line}" fill="none" stroke="${accent}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  ${dots}`;
}

function cover(category, slug) {
  const cat = String(category || 'Article').toUpperCase();
  const accent = accentFor(category);
  const rnd = seeded(slug);
  // The pill is the only text, centred vertically on the left; the rings
  // circle it. Everything sits in the middle band (y 225-675), which is all
  // a 32:9 card crop shows.
  const badgeH = 76;
  const badgeW = 80 + cat.length * 23;
  const badgeX = 120;
  const badgeY = H / 2 - badgeH / 2;
  const cx = badgeX + badgeW / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  ${backdrop(rnd)}
  ${waves(accent, rnd)}
  ${orbits(cx, H / 2, accent, rnd)}
  ${dotMatrix(rnd)}
  ${chartMotif(accent, rnd)}
  ${sparkles(accent, rnd)}

  <rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="${badgeH}" rx="${badgeH / 2}" fill="#14123a" fill-opacity="0.4"/>
  <rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="${badgeH}" rx="${badgeH / 2}" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-opacity="0.75" stroke-width="2"/>
  <text x="${cx}" y="${H / 2}" font-family="Inter" font-weight="700" font-size="34" fill="${accent}" text-anchor="middle" dominant-baseline="central" letter-spacing="3">${esc(cat)}</text>
</svg>`;
}

function render(svg) {
  const resvg = new Resvg(svg, {
    font: { loadSystemFonts: false, fontFiles: FONT_FILES, defaultFontFamily: 'Inter' },
    fitTo: { mode: 'width', value: W },
  });
  return resvg.render();
}

/** The `srcset` value for a post's WebP covers. */
function coverSrcset(slug) {
  return WIDTHS.map((w) => `/assets/images/featured/${slug}-${w}.webp ${w}w`).join(', ');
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
 * @param {string} outDir  absolute path to write the images into
 * @param {object} [opts]
 * @param {boolean} [opts.incremental] skip covers already newer than their source
 * @param {function} [opts.log] per-file logger
 * @returns {Promise<{written:number, skipped:number}>} counted per post
 */
async function generateFeaturedImages(outDir, { incremental = false, log = () => {} } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const scriptMtime = fs.statSync(__filename).mtimeMs;
  let written = 0;
  let skipped = 0;

  const files = fs.readdirSync(POSTS_DIR).filter((f) => f.endsWith('.md'));
  const valid = new Set();
  for (const file of files) {
    const slug = file.replace(/\.md$/, '');
    const pngName = `${slug}.png`;
    const webps = WIDTHS.map((width) => ({ width, name: `${slug}-${width}.webp` }));
    const names = [pngName, ...webps.map((w) => w.name)];
    names.forEach((name) => valid.add(name));
    const srcPath = path.join(POSTS_DIR, file);
    const ref = Math.max(fs.statSync(srcPath).mtimeMs, scriptMtime);
    if (incremental && names.every((name) => upToDate(path.join(outDir, name), ref))) {
      skipped++;
      continue;
    }
    const { data } = matter(fs.readFileSync(srcPath, 'utf8'));
    const png = render(cover(data.category, slug)).asPng();
    fs.writeFileSync(path.join(outDir, pngName), png);
    await Promise.all(webps.map(({ width, name }) => sharp(png)
      .resize({ width })
      .webp({ quality: 92, smartSubsample: true })
      .toFile(path.join(outDir, name))));
    written++;
    log(`✓ featured/${slug} (png + ${webps.length} webp)`);
  }

  // Prune orphans (posts that were deleted/renamed)
  for (const f of fs.readdirSync(outDir)) {
    if (/\.(png|webp)$/.test(f) && !valid.has(f)) {
      fs.unlinkSync(path.join(outDir, f));
      log(`✗ removed orphan featured/${f}`);
    }
  }

  return { written, skipped };
}

module.exports = { generateFeaturedImages, coverSrcset };

// CLI: `node scripts/generate-featured.js [outDir]`
if (require.main === module) {
  const outDir = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.join(__dirname, '..', '_site', 'assets', 'images', 'featured');
  generateFeaturedImages(outDir, { incremental: false, log: console.log })
    .then(({ written, skipped }) => console.log(`\nGenerated ${written} featured cover(s) (${skipped} skipped) in ${outDir}`))
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
