// Refuses a docs build the site's CloudFront Function would serve differently from GitHub Pages:
// every page must answer at its clean URL, every directory index must get its slash, and nothing
// may take the paths the games own.
import { existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

import { loadFunction, viewerRequest } from './functions/load.mjs';

const dist = process.argv[2];
if (!dist || !existsSync(join(dist, 'index.html'))) throw new Error('usage: check-build.mjs <website/.vitepress/dist>');
const handler = loadFunction('site-request.js');
const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => relative(dist, join(e.parentPath, e.name)).split('\\').join('/'));
const problems = [];

for (const file of files.filter((f) => f.endsWith('.html') && f !== '404.html')) {
  const clean = `/${file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '')}`;
  const out = handler(viewerRequest(clean));
  if (out.uri !== `/${file}`) problems.push(`${clean} would read ${out.uri ?? `a ${out.statusCode}`}, not /${file}`);
  if (clean.endsWith('/') && clean !== '/') {
    const bare = handler(viewerRequest(clean.slice(0, -1)));
    if (bare.statusCode !== 301 || bare.headers.location.value !== clean) problems.push(`${clean.slice(0, -1)} must redirect to ${clean}: add it to INDEX_DIRS in functions/site-request.js`);
  }
}
if (!files.includes('404.html')) problems.push('no 404.html');
if (files.some((f) => f === 'games.html' || f.startsWith('games/'))) problems.push('/games belongs to the games bucket: the docs cannot have it');

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`build ok: ${files.length} files`);
