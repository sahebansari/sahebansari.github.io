/**
 * Generates the site icon set as PNGs from the existing SVG assets.
 *
 *   - ms-icon-70x70.png, ms-icon-150x150.png, ms-icon-310x150.png,
 *     ms-icon-310x310.png   → Windows tiles (referenced by browserconfig.xml)
 *   - icon-192.png, icon-512.png, icon-512-maskable.png → PWA install icons
 *
 * Same pipeline as generate-og.js / generate-featured.js: SVG rasterised with
 * resvg using the bundled Inter fonts, run from the `eleventy.before` hook,
 * so no binary has to be committed. Standalone:
 *
 *   npm run icons          # writes into _site/assets/images
 *
 * Two artwork sources:
 *   - The full logo.svg seal, for tiles large enough to read it (>=150px).
 *   - A compact "SA" monogram chip (same mark as the OG cards) for the small
 *     70px tile, where the seal's circular lettering turns to noise.
 *
 * Requires: @resvg/resvg-js (build dependency).
 */

const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const ROOT = path.join(__dirname, '..');
const LOGO_SVG = path.join(ROOT, 'src', 'assets', 'images', 'logo.svg');
const FONT_DIR = path.join(__dirname, 'fonts');

// Bundled Inter (SIL OFL 1.1) — same as the other generators.
const FONT_FILES = [
  path.join(FONT_DIR, 'Inter-Regular.ttf'),
  path.join(FONT_DIR, 'Inter-SemiBold.ttf'),
  path.join(FONT_DIR, 'Inter-Bold.ttf'),
];

// ViewBox of logo.svg, used to scale the seal without distortion.
const LOGO_VIEWBOX = '0 0 18.661743456224116 19.090153749794965';

const BRAND_BG_START = '#06264d';
const BRAND_BG_END = '#2a0a52';

/** Extract the inner markup + viewBox of logo.svg. */
function readLogo() {
  const raw = fs.readFileSync(LOGO_SVG, 'utf8');
  const inner = raw.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return inner;
}

/** The compact "SA" monogram chip used by the OG cards. */
function monogramChip(size, { radius = 0.22, labelSize = 0.42 } = {}) {
  return `
  <defs>
    <linearGradient id="mark" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1a96ff"/>
      <stop offset="1" stop-color="#a51aff"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${size * radius}" fill="url(#mark)"/>
  <text x="${size / 2}" y="${size / 2}" font-family="Inter" font-weight="700"
        font-size="${size * labelSize}" fill="#ffffff" text-anchor="middle"
        dominant-baseline="central" letter-spacing="${-size * 0.01}">SA</text>`;
}

/** The full logo.svg seal, scaled into a box and centred. */
function seal(inner, size, scale) {
  const vbW = 18.661743456224116;
  const vbH = 19.090153749794965;
  const box = size * scale;
  const w = box;
  const h = (box * vbH) / vbW;
  const x = (size - w) / 2;
  const y = (size - h) / 2;
  return `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${LOGO_VIEWBOX}">${inner}</svg>`;
}

/**
 * Background plate behind the artwork.
 *
 * The logo.svg seal is drawn in dark navy + orange and was designed for a
 * light surface, so it sits on a white plate. (On the dark brand gradient the
 * navy ring and lettering lose contrast and the seal becomes unreadable.)
 * The compact "SA" chip carries its own gradient fill and needs no plate.
 */
function plate(w, h, { rounded = true, dark = false } = {}) {
  const r = rounded ? Math.min(w, h) * 0.22 : 0;
  if (dark) {
    return `
  <defs>
    <linearGradient id="plate" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${BRAND_BG_START}"/>
      <stop offset="1" stop-color="${BRAND_BG_END}"/>
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" rx="${r}" fill="url(#plate)"/>`;
  }
  return `<rect width="${w}" height="${h}" rx="${r}" fill="#ffffff"/>`;
}

/**
 * Build one square icon.
 * @param {number} size      output edge length in px
 * @param {object} opts
 * @param {string} opts.inner logo.svg inner markup
 * @param {'seal'|'chip'} opts.art  which artwork to use
 * @param {boolean} opts.maskable full-bleed background + safe-zone artwork
 */
function squareIcon(size, { inner, art = 'seal', maskable = false } = {}) {
  const body =
    art === 'chip'
      ? monogramChip(size, { radius: maskable ? 0 : 0.22 })
      : maskable
        ? plate(size, size, { rounded: false }) + seal(inner, size, 0.6)
        : plate(size, size, { rounded: true }) + seal(inner, size, 0.78);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${body}</svg>`;
  return new Resvg(svg, {
    font: { loadSystemFonts: false, fontFiles: FONT_FILES, defaultFontFamily: 'Inter' },
    fitTo: { mode: 'width', value: size },
  })
    .render()
    .asPng();
}

/** Wide Windows tile (310x150) — seal centred on a brand plate, aspect kept. */
function wideIcon(w, h, { inner }) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  ${plate(w, h, { rounded: true })}
  ${seal(inner, h, 0.86)}
</svg>`;
  return new Resvg(svg, {
    font: { loadSystemFonts: false, fontFiles: FONT_FILES, defaultFontFamily: 'Inter' },
    fitTo: { mode: 'width', value: w },
  })
    .render()
    .asPng();
}

/**
 * Generate the full icon set into `outDir`.
 * @param {string} outDir absolute path to write the PNGs into
 * @returns {{written:number, files:string[]}}
 */
function generateIcons(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const inner = readLogo();
  const files = [];

  // Windows tiles — the 70px tile uses the monogram chip, the rest the seal.
  const tiles = [
    { name: 'ms-icon-70x70.png', make: () => squareIcon(70, { inner, art: 'chip' }) },
    { name: 'ms-icon-150x150.png', make: () => squareIcon(150, { inner, art: 'seal' }) },
    { name: 'ms-icon-310x310.png', make: () => squareIcon(310, { inner, art: 'seal' }) },
    { name: 'ms-icon-310x150.png', make: () => wideIcon(310, 150, { inner }) },
  ];

  // PWA icons.
  const pwa = [
    { name: 'icon-192.png', make: () => squareIcon(192, { inner, art: 'seal' }) },
    { name: 'icon-512.png', make: () => squareIcon(512, { inner, art: 'seal' }) },
    // Maskable: full-bleed background, artwork inside the 80% safe zone.
    { name: 'icon-512-maskable.png', make: () => squareIcon(512, { inner, art: 'seal', maskable: true }) },
  ];

  for (const item of [...tiles, ...pwa]) {
    fs.writeFileSync(path.join(outDir, item.name), item.make());
    files.push(item.name);
  }

  return { written: files.length, files };
}

module.exports = { generateIcons };

// CLI: `node scripts/generate-icons.js [outDir]`
if (require.main === module) {
  const outDir = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.join(__dirname, '..', '_site', 'assets', 'images');
  const { written, files } = generateIcons(outDir);
  console.log(`Generated ${written} icon(s) in ${outDir}:`);
  files.forEach((f) => console.log(`  ✓ ${f}`));
}
