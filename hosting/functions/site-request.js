// CloudFront Function (cloudfront-js-2.0), viewer request, on every path of the site but /games.
// It reproduces what GitHub Pages did for the VitePress build: clean URLs, the slash a directory
// URL gets, and www sent to the apex.

// Directories of the build that have an index.html: `hosting/deploy release` refuses a build
// whose list differs, because GitHub Pages redirected /examples to /examples/ by looking.
const INDEX_DIRS = ['/examples', '/reference', '/tutorials/build-an-fps'];

// The runtime has no for...of.
function query(qs) {
  const parts = [];
  Object.keys(qs).forEach((key) => {
    (qs[key].multiValue || [qs[key]]).forEach((v) => parts.push(v.value === '' ? key : `${key}=${v.value}`));
  });
  return parts.length ? `?${parts.join('&')}` : '';
}

function redirect(location) {
  return { statusCode: 301, statusDescription: 'Moved Permanently', headers: { location: { value: location }, 'cache-control': { value: 'public, max-age=3600' } } };
}

function handler(event) {
  const request = event.request;
  const uri = request.uri;
  const host = request.headers.host ? request.headers.host.value : '';
  if (host === 'www.marble3.dev') return redirect(`https://marble3.dev${uri}${query(request.querystring)}`);
  if (uri.endsWith('/')) {
    request.uri = `${uri}index.html`;
  } else if (INDEX_DIRS.includes(uri)) {
    return redirect(`${uri}/${query(request.querystring)}`);
  } else if (!uri.slice(uri.lastIndexOf('/') + 1).includes('.')) {
    request.uri = `${uri}.html`;
  }
  return request;
}
