// Writes public/logo.svg, apple-touch-icon.png and og.png from theme/art/logos.ts, so the favicon and
// the social card stay the header's prism marbles. Run from website/ after changing the logo:
// node scripts/brand-assets.mjs (Node ≥ 23 for the .ts import; Playwright's chromium from the root).
import fs from 'node:fs';
import { chromium } from 'playwright';

import { LOGOS } from '../.vitepress/theme/art/logos.ts';

// The prism light tokens of custom.css, fixed, since a favicon cannot read the page's variables.
const STYLE =
  '.b{fill:#2fbf98;stroke:#0b5a49}.s{fill:#13876c}.w{fill:#b7abff}.h{fill:#9ff0d8}' +
  '.a .b{fill:#7a66ff}.a .s{fill:#5038d6}.a .w{fill:#9ff0d8}.a .h{fill:#b7abff}.g{display:none}';
const svg = LOGOS.prism
  .replace(' class="m3-logo"', '')
  .replace(/ role="img" aria-label="[^"]*"/, '')
  .replace('>', `><style>${STYLE}</style>`);
fs.writeFileSync('public/logo.svg', svg + '\n');

const page = (w, h, body) =>
  `<html><body style="margin:0;width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center;gap:56px;background:#141320;font-family:Inter,system-ui,sans-serif">${body}</body></html>`;
const browser = await chromium.launch({ headless: true });
const shoot = async (file, w, h, body) => {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  await p.setContent(page(w, h, body));
  await p.screenshot({ path: file });
  await p.close();
};
await shoot('public/apple-touch-icon.png', 180, 180, svg.replace('<svg', '<svg width="132"'));
await shoot(
  'public/og.png',
  1200,
  630,
  svg.replace('<svg', '<svg height="300"') +
    '<div><div style="font-size:132px;font-weight:800;letter-spacing:-0.02em;color:#9d90ff">Marble<span style="color:#63e0bf">3</span></div>' +
    '<div style="font-size:40px;color:#d7d5e6;margin-top:8px">Small 3D games for the web</div></div>',
);
await browser.close();
