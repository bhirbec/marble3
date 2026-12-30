// Checks a deployed stage over HTTPS: what GitHub Pages answered must still be answered, and the
// games must be served apart from the site. Exits 1 on any failure.
//
//   node hosting/check.mjs --site <https://origin> --play <https://origin> [--build <dist>]
//                          [--resolve <cloudfront domain>] [--game <slug>]
// --resolve connects to that CloudFront name while asking for the site's own host: prod checked
// with its certificate before DNS points at it.
import { lookup as dnsLookup } from 'node:dns';
import { existsSync, readdirSync } from 'node:fs';
import https from 'node:https';
import http from 'node:http';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { site: { type: 'string' }, play: { type: 'string' }, build: { type: 'string' }, resolve: { type: 'string' }, game: { type: 'string' } } });
const site = new URL(values.site);
const play = new URL(values.play);
const results = [];

function request(url, { method = 'GET' } = {}) {
  const u = new URL(url);
  // Every name the site answers for (marble3.dev, www) goes to the CloudFront name given.
  const lookup = values.resolve && u.hostname.endsWith(site.hostname) ? (_h, o, cb) => dnsLookup(values.resolve, o, cb) : undefined;
  const client = u.protocol === 'http:' ? http : https;
  return new Promise((resolve, reject) => {
    const req = client.request(u, { method, lookup, timeout: 20000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => req.destroy(new Error(`timeout: ${url}`)));
    req.on('error', reject);
    req.end();
  });
}

async function check(name, fn) {
  try {
    const problem = await fn();
    results.push({ name, ok: !problem, problem });
  } catch (e) {
    results.push({ name, ok: false, problem: e.message });
  }
}
const expect = (cond, problem) => (cond ? null : problem);
const at = (path) => new URL(path, site).href;
async function pool(items, size, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}

// Pages and the URLs GitHub Pages gave them.
for (const [path, status, location] of [
  ['/', 200],
  ['/guide/getting-started', 200],
  ['/guide/getting-started.html', 200],
  ['/examples/', 200],
  ['/examples', 301, '/examples/'],
  ['/tutorials/build-an-fps', 301, '/tutorials/build-an-fps/'],
  ['/reference/', 200],
  ['/play/crate-field', 200],
  ['/guide/getting-started/', 404],
  ['/no-such-page', 404],
  ['/sitemap.xml', 200],
  ['/robots.txt', 200],
  ['/og.png', 200],
]) {
  await check(`${path} → ${status}`, async () => {
    const r = await request(at(path));
    if (r.status !== status) return `got ${r.status}`;
    if (location && new URL(r.headers.location, site).pathname !== location) return `to ${r.headers.location}`;
    if (status === 404) return expect(r.body.includes('<title>404 | Marble3</title>'), 'not the site 404 page');
    return null;
  });
}

await check('home page: canonical, HTML, HSTS, nosniff', async () => {
  const r = await request(at('/'));
  return (
    expect(/^text\/html/.test(r.headers['content-type']), `content-type ${r.headers['content-type']}`) ??
    expect(r.body.includes('<link rel="canonical" href="https://marble3.dev/">'), 'no canonical') ??
    expect(/max-age=\d+/.test(r.headers['strict-transport-security'] ?? ''), 'no HSTS') ??
    expect(r.headers['x-content-type-options'] === 'nosniff', 'no nosniff')
  );
});
await check('http:// → https:// (301)', async () => {
  const r = await request(at('/guide/').replace('https:', 'http:'));
  return expect(r.status === 301 && r.headers.location === at('/guide/'), `${r.status} ${r.headers.location}`);
});
// Staging serves prod's pages, canonical links and all: never indexed. Prod always is.
await check(site.hostname === 'staging.marble3.dev' ? 'X-Robots-Tag: noindex' : 'no X-Robots-Tag', async () => {
  const tag = (await request(at('/'))).headers['x-robots-tag'];
  return site.hostname === 'staging.marble3.dev' ? expect(tag === 'noindex', `X-Robots-Tag ${tag}`) : expect(!tag, `X-Robots-Tag ${tag}`);
});
if (site.hostname === 'marble3.dev') {
  await check('www → apex (301, path and query kept)', async () => {
    const r = await request('https://www.marble3.dev/guide/getting-started?x=1');
    return expect(r.status === 301 && r.headers.location === 'https://marble3.dev/guide/getting-started?x=1', `${r.status} ${r.headers.location}`);
  });
}

// Every page the sitemap lists.
await check('every sitemap URL answers 200', async () => {
  const xml = (await request(at('/sitemap.xml'))).body;
  const paths = [...xml.matchAll(/<loc>https:\/\/marble3\.dev([^<]*)<\/loc>/g)].map((m) => m[1] || '/');
  if (paths.length < 50) return `only ${paths.length} URLs in the sitemap`;
  const failed = [];
  await pool(paths, 8, async (p) => {
    const r = await request(at(p));
    if (r.status !== 200) failed.push(`${p} ${r.status}`);
  });
  return expect(!failed.length, `${failed.length}/${paths.length} failed: ${failed.slice(0, 5).join(', ')}`);
});

// Every file of the build, with its type and how long it may be cached.
const TYPES = { html: /^text\/html/, js: /javascript/, css: /^text\/css/, wasm: /^application\/wasm$/, json: /json/, xml: /xml/, svg: /^image\/svg\+xml/, png: /^image\/png/, webp: /^image\/webp/, woff2: /^font\/woff2/, glb: /^model\/gltf-binary|octet-stream/, txt: /^text\/plain/ };
if (values.build && existsSync(values.build)) {
  await check('every file of the build: 200, type, cache', async () => {
    const files = readdirSync(values.build, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => relative(values.build, join(e.parentPath, e.name)).split('\\').join('/'));
    const failed = [];
    await pool(files, 16, async (f) => {
      const r = await request(at(`/${f}`), { method: 'HEAD' });
      const ext = f.slice(f.lastIndexOf('.') + 1);
      const hashed = /^assets\/(?!skybox\/).*\.[\w-]{8}\.(lean\.)?\w+$/.test(f);
      const cache = r.headers['cache-control'] ?? '';
      if (f === '404.html' ? r.status !== 200 && r.status !== 404 : r.status !== 200) failed.push(`${f} ${r.status}`);
      else if (TYPES[ext] && !TYPES[ext].test(r.headers['content-type'] ?? '')) failed.push(`${f} ${r.headers['content-type']}`);
      else if (hashed !== cache.includes('immutable')) failed.push(`${f} cache-control ${cache}`);
    });
    return expect(!failed.length, `${failed.length}/${files.length}: ${failed.slice(0, 5).join(', ')}`);
  });
}

// The games: the catalogue, and code kept off the site's origin.
await check('/games: the catalogue', async () => {
  const r = await request(at('/games'));
  return expect(r.status === 200 && r.body.includes('<link rel="canonical" href="https://') && r.body.includes('/games">'), `${r.status}`);
});
await check('/games/ → /games (301)', async () => {
  const r = await request(at('/games/'));
  return expect(r.status === 301 && r.headers.location === '/games', `${r.status} ${r.headers.location}`);
});
await check('/games/<unknown> → 404', async () => expect((await request(at('/games/no-such-game-here'))).status === 404, 'not 404'));
for (const path of ['/registry/index.json', '/builds/x/y/index.html']) {
  await check(`site does not serve ${path}`, async () => expect((await request(at(path))).status === 404, 'not 404'));
}
await check('play origin is another site than the site', async () => expect(play.hostname !== site.hostname && !play.hostname.endsWith('.marble3.dev'), play.hostname));
await check('play origin does not serve pages, registry or root', async () => {
  for (const p of ['/', '/index.html', '/games/index.html', '/registry/']) {
    const r = await request(new URL(p, play).href);
    if (r.status < 400) return `${p} ${r.status}`;
  }
  return null;
});

if (values.game) {
  await check(`/games/${values.game}: page, frame and build`, async () => {
    const r = await request(at(`/games/${values.game}`));
    if (r.status !== 200) return `page ${r.status}`;
    const src = r.body.match(/<iframe src="([^"]+)"/)?.[1];
    if (!src || new URL(src).origin !== play.origin) return `frame ${src}`;
    if (!r.body.includes('sandbox="allow-scripts allow-same-origin allow-pointer-lock"')) return 'frame not sandboxed';
    if (!r.body.includes(`frame-src ${play.origin}`)) return 'no frame-src';
    const b = await request(src);
    if (b.status !== 200) return `build ${b.status}`;
    const csp = b.headers['content-security-policy'] ?? '';
    return expect(csp.includes(`frame-ancestors ${site.origin}`), `build CSP "${csp}"`) ?? expect(/immutable/.test(b.headers['cache-control'] ?? ''), 'build not immutable');
  });
  await check(`/games/${values.game} listed in /games`, async () => expect((await request(at('/games'))).body.includes(`href="/games/${values.game}"`), 'not listed'));
}

for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${r.ok ? '' : `: ${r.problem}`}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed} passed, ${failed} failed (${site.origin}${values.resolve ? ` via ${values.resolve}` : ''})`);
process.exit(failed ? 1 : 0);
