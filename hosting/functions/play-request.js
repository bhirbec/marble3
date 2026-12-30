// CloudFront Function (cloudfront-js-2.0), viewer request, on the play origin: a build is
// /<slug>/<build>/ and its files, read from builds/<slug>/<build>/ in the games bucket.

function handler(event) {
  const request = event.request;
  const uri = request.uri;
  if (uri.endsWith('/')) {
    request.uri = `${uri}index.html`;
  } else if (!uri.slice(uri.lastIndexOf('/') + 1).includes('.')) {
    // Relative URLs in the game's page resolve against the directory: it must end with a slash.
    return { statusCode: 301, statusDescription: 'Moved Permanently', headers: { location: { value: `${uri}/` } } };
  }
  return request;
}
