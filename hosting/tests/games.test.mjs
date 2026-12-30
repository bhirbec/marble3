import { describe, expect, it } from 'vitest';

import { BUILD_ID, catalogueJson, published, renderCatalogue, renderGamePage, slugProblem } from '../games.mjs';

const site = 'https://marble3.dev';
const playOrigin = 'https://d1play.cloudfront.net';
const game = (slug, state, publishedAt, extra = {}) => ({ slug, state, title: slug, publishedAt, build: '20261230t000000z-abcdef', ...extra });

describe('slugs', () => {
  it.each(['marble-run', 'a', 'level-2', 'x'.repeat(48)])('takes %s', (s) => expect(slugProblem(s)).toBeNull());
  it.each(['', 'Marble', 'marble_run', '-x', 'x-', 'a--b', 'a/b', '..', 'x'.repeat(49), 'index', 'new', 'api', 'catalogue'])('refuses %j', (s) => expect(slugProblem(s)).not.toBeNull());
  it('build ids are the publisher format', () => expect(BUILD_ID.test('20261230t061500z-ab12cd')).toBe(true));
});

describe('pages', () => {
  it('a game page frames the play origin, sandboxed, with no script of its own', () => {
    const html = renderGamePage({ site, playOrigin, game: game('marble-run', 'published', '2026-12-30') });
    expect(html).toContain(`<iframe src="${playOrigin}/marble-run/20261230t000000z-abcdef/"`);
    expect(html).toContain('sandbox="allow-scripts allow-same-origin allow-pointer-lock"');
    expect(html).toContain(`script-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; frame-src ${playOrigin};`);
    expect(html).toContain('<link rel="canonical" href="https://marble3.dev/games/marble-run">');
    expect(html).not.toContain('<script');
  });
  it('escapes what a creator wrote', () => {
    const html = renderGamePage({ site, playOrigin, game: game('x', 'published', '2026', { title: '<img src=x onerror=alert(1)>"' }) });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;&quot;');
  });
  it('the catalogue lists published games only, newest first', () => {
    const entries = [game('old', 'published', '2026-12-01'), game('secret', 'claimed'), game('gone', 'unpublished', '2026-12-02'), game('new', 'published', '2026-12-29')];
    expect(published(entries).map((g) => g.slug)).toEqual(['new', 'old']);
    const html = renderCatalogue({ site, entries });
    expect(html.indexOf('/games/new')).toBeLessThan(html.indexOf('/games/old'));
    expect(html).not.toMatch(/secret|gone/);
    expect(JSON.parse(catalogueJson(entries)).map((g) => g.slug)).toEqual(['new', 'old']);
    expect(catalogueJson(entries)).not.toContain('build');
  });
  it('an empty catalogue says so', () => expect(renderCatalogue({ site, entries: [] })).toContain('No games published yet.'));
});
