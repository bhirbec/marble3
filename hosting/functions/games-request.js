// CloudFront Function (cloudfront-js-2.0), viewer request, on /games and /games/* of the site.
// /games is the catalogue and /games/<slug> one game's page, both without a trailing slash; the
// objects are games/index.html and games/<slug>/index.html in the games bucket (hosting/games.mjs).

function redirect(location) {
  return { statusCode: 301, statusDescription: 'Moved Permanently', headers: { location: { value: location }, 'cache-control': { value: 'public, max-age=3600' } } };
}

function handler(event) {
  const request = event.request;
  const uri = request.uri;
  const host = request.headers.host ? request.headers.host.value : '';
  if (host === 'www.marble3.dev') return redirect(`https://marble3.dev${uri}`);
  if (uri === '/games/') return redirect('/games');
  if (uri === '/games') {
    request.uri = '/games/index.html';
  } else if (/^\/games\/[a-z0-9-]+\/$/.test(uri)) {
    return redirect(uri.slice(0, -1));
  } else if (/^\/games\/[a-z0-9-]+$/.test(uri)) {
    request.uri = `${uri}/index.html`;
  }
  return request;
}
