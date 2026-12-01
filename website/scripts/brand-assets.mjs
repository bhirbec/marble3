// Writes the favicons (public/brand/<art>.svg, one per art direction), public/logo.svg,
// apple-touch-icon.png and og.png from theme/art/logos.ts and the --m3-l* tokens of
// theme/styles/tokens.css. Run from website/ after changing a mark or its colours:
// node scripts/brand-assets.mjs (Node ≥ 23 for the .ts import; Chrome through the root's Playwright).
import fs from 'node:fs';
import { chromium } from 'playwright';

import { ARTS, DEFAULT_ART } from '../.vitepress/theme/art/ids.ts';
import { MARKS } from '../.vitepress/theme/art/logos.ts';
import { PIXEL_WORDMARK } from '../.vitepress/theme/art/pixels.ts';

const tokens = fs.readFileSync('.vitepress/theme/styles/tokens.css', 'utf8');
// A favicon cannot read the page's variables: copy each direction's logo colours into its file.
const colours = (art, dark) => {
  const block = tokens.match(new RegExp(`:root\\[data-art='${art}'\\]${dark ? '\\.dark' : ''} \\{([^}]*)\\}`))?.[1] ?? '';
  return [...block.matchAll(/(--m3-l[\w-]*):\s*([^;]+);/g)].map(([, name, value]) => `${name}:${value.trim()}`).join(';');
};
const svg = (art, size) =>
  `<svg${size ? ` width="${size}" height="${size}"` : ''} viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">` +
  `<style>:root{${colours(art, false)}}@media (prefers-color-scheme:dark){:root{${colours(art, true)}}}</style>${MARKS[art]}</svg>`;

fs.mkdirSync('public/brand', { recursive: true });
for (const { id } of ARTS) fs.writeFileSync(`public/brand/${id}.svg`, svg(id) + '\n');
fs.writeFileSync('public/logo.svg', svg(DEFAULT_ART) + '\n');

// The social card and the touch icon are the default direction's, on its dark ground.
// A page set from a string cannot load a file: the font goes in as data.
const font = `data:font/woff2;base64,${fs.readFileSync('node_modules/@fontsource-variable/pixelify-sans/files/pixelify-sans-latin-wght-normal.woff2').toString('base64')}`;
const page = (w, h, body) =>
  `<html><head><style>@font-face{font-family:Pixelify;font-weight:400 700;src:url(${font})}` +
  `.m3-pixels{display:block;width:600px;fill:#f4f0ff;filter:drop-shadow(5px 5px 0 #ff3d8b) drop-shadow(-3px -3px 0 #3de0ff)}.m3-pixels .n{fill:#ffe14d}</style></head>` +
  `<body style="margin:0;width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center;gap:72px;background:#0c0a1c;color:#b3a9d9;font-family:Pixelify,monospace">${body}</body></html>`;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const shoot = async (file, w, h, body) => {
  const context = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' });
  const p = await context.newPage();
  await p.setContent(page(w, h, body));
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: file });
  await context.close();
};
await shoot('public/apple-touch-icon.png', 180, 180, svg(DEFAULT_ART, 132));
await shoot(
  'public/og.png',
  1200,
  630,
  svg(DEFAULT_ART, 230) + `<div>${PIXEL_WORDMARK}<div style="font-size:38px;margin-top:44px">Small 3D games for the web</div></div>`,
);
await browser.close();
