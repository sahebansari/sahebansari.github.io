/**
 * Generates per-post featured cover images.
 *
 *   - featured/<post-slug>-<width>.webp → what the pages show, one per width in
 *     WIDTHS so the browser downloads only the size it needs (`coverSrcset`)
 *   - featured/<post-slug>.png → the full 1600×900 cover, for the image sitemap
 *
 * Covers carry no text except the category pill: the article header and the
 * cards already show the title. The left side has the pill with orbit rings;
 * the right side has a drawing for the post's topic (MOTIFS), varied by a seed
 * from the slug so posts in one topic still differ. The art sits in the
 * vertical middle band, which stays visible in the 32:9 card crop and the 3:1
 * post header crop.
 * Same approach as the OG cards (scripts/generate-og.js): SVG rasterised
 * with resvg using the bundled Inter fonts, resized to WebP with sharp, run from
 * the `eleventy.before` hook, nothing binary committed.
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
const TOPICS_FILE = path.join(__dirname, '..', 'src', '_data', 'topics.json');
const FONT_DIR = path.join(__dirname, 'fonts');

// Bundled Inter (SIL OFL 1.1) — same as generate-og.js.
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

const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];
const between = (rnd, min, max) => Math.round(min + rnd() * (max - min));

/** PDF & documents: a fan of report pages, each with its own chart. */
function documentsMotif(accent, rnd) {
  const page = (x, angle, opacity) => {
    const useLine = rnd() < 0.4;
    const heights = Array.from({ length: 5 }, () => between(rnd, 45, 135));
    const chart = useLine
      ? `<polyline points="${heights.map((h, i) => `${x + 24 + i * 42},${560 - h}`).join(' ')}" fill="none" stroke="${accent}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`
      : heights.map((h, i) => `<rect x="${x + 10 + i * 42}" y="${560 - h}" width="28" height="${h}" rx="4" fill="${i % 2 ? accent : '#6366f1'}"/>`).join('');
    const lines = [0, 1, 2].map((i) => `<rect x="${x + 6}" y="${332 + i * 22}" width="${between(rnd, 130, 208)}" height="8" rx="4" fill="#c9c8e4"/>`).join('');
    return `<g transform="rotate(${angle} ${x + 110} 450)" opacity="${opacity}">
    <rect x="${x - 20}" y="262" width="260" height="376" rx="14" fill="#f8f8ff"/>
    <rect x="${x + 6}" y="292" width="${between(rnd, 90, 160)}" height="18" rx="5" fill="${accent}"/>
    ${lines}${chart}
    <rect x="${x + 6}" y="584" width="208" height="26" rx="6" fill="#e6e5f6"/></g>`;
  };
  const tilt = between(rnd, 6, 11);
  return page(910, -tilt, 0.5) + page(1270, tilt, 0.5) + page(1090, 0, 1);
}

/** ASP.NET Core & APIs: requests and responses as a small network. */
function apiMotif(accent, rnd) {
  const labels = ['{ }', pick(rnd, ['GET', 'PUT']), pick(rnd, ['POST', 'PATCH']), pick(rnd, ['200', '304']), pick(rnd, ['201', '204', '401']), 'API'];
  const shift = () => between(rnd, -16, 16);
  const nodes = [[835, 450], [1030, 325 + shift()], [1030, 575 + shift()], [1235, 325 + shift()], [1235, 575 + shift()], [1415, 450]];
  const cross = rnd() < 0.5 ? [1, 4] : [2, 3];
  const links = [[0, 1], [0, 2], [1, 3], [2, 4], cross, [3, 5], [4, 5]].map(([a, b]) => {
    const [x1, y1] = nodes[a];
    const [x2, y2] = nodes[b];
    const mid = (x1 + x2) / 2;
    return `<path d="M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}" fill="none" stroke="${accent}" stroke-opacity="0.65" stroke-width="6" stroke-dasharray="1 15" stroke-linecap="round"/>`;
  });
  const boxes = nodes.map(([x, y], i) => `<rect x="${x - 66}" y="${y - 44}" width="132" height="88" rx="20" fill="#1b1c52" stroke="${accent}" stroke-width="4"/>
  <text x="${x}" y="${y}" font-family="Inter" font-weight="700" font-size="30" fill="#ffffff" text-anchor="middle" dominant-baseline="central">${labels[i]}</text>`);
  return links.concat(boxes).join('\n  ');
}

/** Architecture: stacked isometric blocks, one of them highlighted. */
function blocksMotif(accent, rnd) {
  const block = (x, y, color, strength) => `
  <path d="M${x},${y} l90,-48 l90,48 l-90,48z" fill="${color}" fill-opacity="${strength}"/>
  <path d="M${x},${y} l90,48 v88 l-90,-48z" fill="${color}" fill-opacity="${(strength * 0.62).toFixed(2)}"/>
  <path d="M${x + 180},${y} l-90,48 v88 l90,-48z" fill="${color}" fill-opacity="${(strength * 0.36).toFixed(2)}"/>`;
  const spots = [[920, 480], [1100, 480], [1280, 480], [1010, 344], [1190, 344]];
  const special = between(rnd, 0, 4);
  return spots.map(([x, y], i) => block(x, y, i === special ? '#f472b6' : accent, i === special ? 0.95 : 0.55 + rnd() * 0.3)).join('');
}

/** Frontend & design: a row of colour swatches. */
function swatchesMotif(accent, rnd) {
  const colors = ['#6366f1', '#a855f7', '#ec4899', '#f97316', accent];
  const first = between(rnd, 0, 4);
  return colors.map((_, i) => {
    const color = colors[(i + first) % colors.length];
    const y = between(rnd, 290, 345);
    const x = 860 + i * 130;
    return `<rect x="${x}" y="${y}" width="110" height="270" rx="24" fill="${color}" fill-opacity="0.9"/><circle cx="${x + 55}" cy="${y + 225}" r="16" fill="#ffffff" fill-opacity="0.85"/>`;
  }).join('\n  ');
}

/** Performance & accessibility: a gauge with two rings and a needle. */
function gaugeMotif(accent, rnd) {
  const cx = 1180;
  const cy = 600;
  const point = (r, share) => {
    const a = Math.PI * (1 - share);
    return [Math.round(cx + r * Math.cos(a)), Math.round(cy - r * Math.sin(a))];
  };
  const arc = (r, share, color, opacity) => {
    const [x, y] = point(r, share);
    return `<path d="M${cx - r},${cy} A${r},${r} 0 0 1 ${x},${y}" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="34" stroke-linecap="round"/>`;
  };
  const score = 0.68 + rnd() * 0.22;
  const [nx, ny] = point(185, score);
  return [
    arc(290, 1, '#ffffff', 0.14), arc(290, score, accent, 1),
    arc(225, 1, '#ffffff', 0.1), arc(225, 0.4 + rnd() * 0.35, '#a855f7', 0.9),
    `<line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="#ffffff" stroke-width="12" stroke-linecap="round"/>`,
    `<circle cx="${cx}" cy="${cy}" r="22" fill="#ffffff"/>`,
  ].join('\n  ');
}

/** Tooling: a terminal window with a few lines of output. */
function terminalMotif(accent, rnd) {
  const colors = ['#ffffff', accent, '#a855f7', '#4ade80'];
  const lines = [0, 1, 2, 3].map((i) => `<rect x="${i === 0 ? 916 : 880}" y="${360 + i * 54}" width="${between(rnd, 190, 480)}" height="20" rx="10" fill="${colors[(i + between(rnd, 0, 3)) % 4]}" fill-opacity="0.8"/>`);
  return `<rect x="840" y="270" width="660" height="360" rx="22" fill="#12123a" stroke="${accent}" stroke-opacity="0.6" stroke-width="3"/>
  ${['#ff5f57', '#febc2e', '#28c840'].map((c, i) => `<circle cx="${880 + i * 34}" cy="308" r="9" fill="${c}"/>`).join('')}
  <path d="M880,358 l14,12 l-14,12" fill="none" stroke="${accent}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  ${lines.join('\n  ')}`;
}

/** Career & writing: a conversation. */
function speechMotif(accent, rnd) {
  const bubble = (x, y, w, h, tail, fill, opacity, ink) => {
    const tx = tail === 'left' ? x + 60 : x + w - 60;
    const dir = tail === 'left' ? -1 : 1;
    const lines = [0, 1].map((i) => `<rect x="${x + 36}" y="${y + 38 + i * 36}" width="${between(rnd, Math.round(w * 0.4), w - 72)}" height="14" rx="7" fill="${ink}" fill-opacity="0.6"/>`).join('');
    return `<g opacity="${opacity}"><path d="M${tx - 24},${y + h - 6} h48 l${dir * 34},44z" fill="${fill}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="34" fill="${fill}"/>${lines}</g>`;
  };
  const w1 = between(rnd, 340, 420);
  const w2 = between(rnd, 340, 420);
  return bubble(860, 272, w1, 134, 'left', accent, 0.95, '#14123a')
    + bubble(1500 - w2, 452, w2, 134, 'right', '#f8f8ff', 0.95, '#6366f1');
}

// Topic slug (src/_data/topics.json) → its art. A post's first topic decides;
// a post without a topic gets the chart.
const MOTIFS = {
  'terra-pdf': documentsMotif,
  'aspnet-core': apiMotif,
  'architecture': blocksMotif,
  'frontend-design': swatchesMotif,
  'performance-accessibility': gaugeMotif,
  'tooling-workflows': terminalMotif,
  'career-writing': speechMotif,
};

function motifFor(slug, topics) {
  const topic = topics.find((t) => t.posts.includes(slug));
  return (topic && MOTIFS[topic.slug]) || chartMotif;
}

function cover(category, slug, topics) {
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
  ${motifFor(slug, topics)(accent, rnd)}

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
  const scriptMtime = Math.max(fs.statSync(__filename).mtimeMs, fs.statSync(TOPICS_FILE).mtimeMs);
  let written = 0;
  let skipped = 0;

  const { topics } = JSON.parse(fs.readFileSync(TOPICS_FILE, 'utf8'));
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
    const png = render(cover(data.category, slug, topics)).asPng();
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
