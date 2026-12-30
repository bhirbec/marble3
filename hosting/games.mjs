// The contract between the site and whatever publishes games to it: names, keys, caching and the
// two pages a game gets on marble3.dev. CONTRACT.md beside this file says the rest.

/** A game's address, unique across the site: lowercase words joined by single hyphens. */
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_MAX = 48;
/** Names a game cannot take: the catalogue's own pages, and words later features will want. */
export const RESERVED = new Set([
  'index', 'new', 'create', 'edit', 'publish', 'search', 'tags', 'tag', 'latest', 'popular', 'random',
  'catalogue', 'catalog', 'api', 'assets', 'static', 'embed', 'play', 'engine', 'marble3', 'admin',
  'account', 'login', 'logout', 'settings', 'about', 'help', 'feed', 'rss', 'sitemap',
]);
/** A build is never overwritten: a new upload is a new id, so its files can be cached for good. */
export const BUILD_ID = /^[a-z0-9][a-z0-9-]{5,63}$/;

export const CATALOGUE_KEY = 'games/index.html';
export const CATALOGUE_JSON_KEY = 'games/index.json';
export const pageKey = (slug) => `games/${slug}/index.html`;
export const registryKey = (slug) => `registry/${slug}.json`;
export const buildPrefix = (slug, build) => `builds/${slug}/${build}/`;

export const PAGE_CACHE = 'public, max-age=60';
export const BUILD_CACHE = 'public, max-age=31536000, immutable';

/** Why `slug` cannot name a game, or null when it can. */
export function slugProblem(slug) {
  if (typeof slug !== 'string' || !SLUG.test(slug)) return 'use lowercase letters, digits and single hyphens';
  if (slug.length > SLUG_MAX) return `at most ${SLUG_MAX} characters`;
  if (RESERVED.has(slug)) return 'reserved';
  return null;
}

export const gameUrl = (site, slug) => `${site}/games/${slug}`;
export const playUrl = (playOrigin, slug, build) => `${playOrigin}/${slug}/${build}/`;

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** What the catalogue lists: published entries only, newest first. */
export const published = (entries) => entries.filter((e) => e.state === 'published').sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1));

const STYLE = `body{margin:0;background:#0c0a1c;color:#e8e6f4;font:16px/1.5 system-ui,sans-serif}a{color:#a78bfa}
header{display:flex;gap:1rem;align-items:baseline;padding:.75rem 1.25rem}header a{text-decoration:none}h1{font-size:1.1rem;margin:0}
main{padding:0 1.25rem 2rem}ul{list-style:none;padding:0;display:grid;gap:1rem;grid-template-columns:repeat(auto-fill,minmax(16rem,1fr))}
li{border:1px solid #2c2650;border-radius:8px;padding:1rem}iframe{display:block;border:0;width:100%;height:calc(100vh - 3.5rem);background:#000}`;

function page({ title, description, canonical, csp, body }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${escape(csp)}">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
<link rel="canonical" href="${escape(canonical)}">
<link rel="icon" type="image/svg+xml" href="/logo.svg">
<style>${STYLE}</style>
</head>
<body>
${body}
</body>
</html>
`;
}

/**
 * The page at /games/<slug>: no script of its own, the game in a sandboxed frame from the play
 * origin, which shares no cookies, storage or credentials with marble3.dev.
 */
export function renderGamePage({ site, playOrigin, game }) {
  const src = playUrl(playOrigin, game.slug, game.build);
  return page({
    title: `${game.title} | Marble3 games`,
    description: game.description || `${game.title}, a game made with Marble3.`,
    canonical: gameUrl(site, game.slug),
    csp: `default-src 'self'; script-src 'none'; style-src 'unsafe-inline'; frame-src ${playOrigin}; base-uri 'none'; form-action 'none'`,
    body: `<header><a href="/games">← Games</a><h1>${escape(game.title)}</h1></header>
<iframe src="${escape(src)}" title="${escape(game.title)}" sandbox="allow-scripts allow-same-origin allow-pointer-lock" allow="fullscreen; gamepad; autoplay" allowfullscreen></iframe>`,
  });
}

/** The page at /games: every published game, linked by its slug. */
export function renderCatalogue({ site, entries }) {
  const games = published(entries);
  const list = games.length
    ? `<ul>\n${games.map((g) => `<li><a href="/games/${escape(g.slug)}">${escape(g.title)}</a>${g.description ? `<p>${escape(g.description)}</p>` : ''}</li>`).join('\n')}\n</ul>`
    : '<p>No games published yet.</p>';
  return page({
    title: 'Games | Marble3',
    description: 'Games made with Marble3, playable in the browser.',
    canonical: `${site}/games`,
    csp: "default-src 'self'; script-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
    body: `<header><a href="/">Marble3</a><h1>Games</h1></header>\n<main>\n${list}\n</main>`,
  });
}

/** The catalogue as data, for whatever lists games elsewhere: public fields of published games only. */
export const catalogueJson = (entries) =>
  JSON.stringify(published(entries).map(({ slug, title, description, publishedAt }) => ({ slug, title, description: description ?? '', publishedAt })));
