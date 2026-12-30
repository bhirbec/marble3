import { describe, expect, it } from 'vitest';

import { loadFunction, viewerRequest } from '../functions/load.mjs';

const site = loadFunction('site-request.js');
const games = loadFunction('games-request.js');
const play = loadFunction('play-request.js');
const location = (r) => (r.statusCode === 301 ? r.headers.location.value : `read ${r.uri}`);

describe('site-request', () => {
  it.each([
    ['/', 'read /index.html'],
    ['/guide/getting-started', 'read /guide/getting-started.html'],
    ['/guide/getting-started.html', 'read /guide/getting-started.html'],
    ['/examples/', 'read /examples/index.html'],
    ['/examples', '/examples/'],
    ['/tutorials/build-an-fps', '/tutorials/build-an-fps/'],
    ['/assets/app.G_MAOlEd.js', 'read /assets/app.G_MAOlEd.js'],
    ['/sitemap.xml', 'read /sitemap.xml'],
  ])('%s → %s', (uri, want) => expect(location(site(viewerRequest(uri)))).toBe(want));

  it('sends www to the apex with path and query', () => {
    const qs = { a: { value: '1' }, b: { value: '', multiValue: [{ value: '' }, { value: '2' }] } };
    expect(location(site(viewerRequest('/guide/hud', { host: 'www.marble3.dev', querystring: qs })))).toBe('https://marble3.dev/guide/hud?a=1&b&b=2');
  });
  it('keeps the query on a directory redirect', () => {
    expect(location(site(viewerRequest('/examples', { querystring: { art: { value: 'riso' } } })))).toBe('/examples/?art=riso');
  });
  it('leaves preview hosts alone', () => {
    expect(location(site(viewerRequest('/guide/hud', { host: 'd123.cloudfront.net' })))).toBe('read /guide/hud.html');
  });
});

describe('games-request', () => {
  it.each([
    ['/games', 'read /games/index.html'],
    ['/games/', '/games'],
    ['/games/index.json', 'read /games/index.json'],
    ['/games/marble-run', 'read /games/marble-run/index.html'],
    ['/games/marble-run/', '/games/marble-run'],
    ['/games/marble-run/cover.webp', 'read /games/marble-run/cover.webp'],
  ])('%s → %s', (uri, want) => expect(location(games(viewerRequest(uri)))).toBe(want));
  it('sends www to the apex', () => expect(location(games(viewerRequest('/games/x', { host: 'www.marble3.dev' })))).toBe('https://marble3.dev/games/x'));
});

describe('play-request', () => {
  it.each([
    ['/marble-run/20261230t061500z-ab12cd/', 'read /marble-run/20261230t061500z-ab12cd/index.html'],
    ['/marble-run/20261230t061500z-ab12cd', '/marble-run/20261230t061500z-ab12cd/'],
    ['/marble-run/20261230t061500z-ab12cd/assets/index-x1.js', 'read /marble-run/20261230t061500z-ab12cd/assets/index-x1.js'],
  ])('%s → %s', (uri, want) => expect(location(play(viewerRequest(uri)))).toBe(want));
});
