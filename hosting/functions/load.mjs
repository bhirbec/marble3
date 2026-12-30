// Runs a CloudFront Function's file in node, for the tests and the build check: the runtime has
// no modules, so the file is evaluated as a script and its `handler` taken from it.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export function loadFunction(file) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  return vm.runInNewContext(`${source}\nhandler`, {}, { filename: file });
}

/** A viewer request as CloudFront hands it to a function. */
export const viewerRequest = (uri, { host = 'marble3.dev', querystring = {} } = {}) => ({
  request: { method: 'GET', uri, querystring, headers: { host: { value: host } }, cookies: {} },
});
