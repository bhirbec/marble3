// /games, /editor and /api belong to the hosted platform that serves this site, not to the docs.
// Run after a build: node website/scripts/check-reserved-paths.mjs [dist]
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RESERVED = ['/games', '/editor', '/api'];
const dist = process.argv[2] ?? fileURLToPath(new URL('../.vitepress/dist', import.meta.url));
const entries = existsSync(dist) ? readdirSync(dist) : [];
// A missing build must not pass as a clean one.
if (!entries.includes('index.html')) {
  console.error(`no build at ${dist}: run "npm run build" in website/ first`);
  process.exit(1);
}
// games.html is the page /games, and games/ everything under it.
const path = (entry) => `/${entry.replace(/\.html$/, '')}`;
const taken = entries.filter((entry) => RESERVED.includes(path(entry)));
for (const entry of taken) console.error(`${path(entry)} is reserved for the hosted platform (README.md, "Hosting"): the build has "${entry}" at its root`);
if (taken.length) process.exit(1);
console.log(`reserved paths free: ${RESERVED.join(', ')}`);
