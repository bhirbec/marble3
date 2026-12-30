// A reference publisher for CONTRACT.md, run with the owner's credentials: what the creator app's
// server will do with PublisherPolicy. It shells out to the AWS CLI, as hosting/deploy does.
//
//   node hosting/publish.mjs <preview|staging|prod> publish <slug> <dir> --title <title> [--description <text>] [--update]
//   node hosting/publish.mjs <preview|staging|prod> unpublish <slug>
//   node hosting/publish.mjs <preview|staging|prod> catalogue
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { STAGES, siteOrigin } from './stages.mjs';
import { BUILD_CACHE, CATALOGUE_JSON_KEY, CATALOGUE_KEY, PAGE_CACHE, buildPrefix, catalogueJson, pageKey, registryKey, renderCatalogue, renderGamePage, slugProblem } from './games.mjs';

const env = { ...process.env, AWS_PROFILE: process.env.AWS_PROFILE ?? 'marble3', AWS_REGION: 'us-east-1', AWS_PAGER: '' };
const aws = (...args) => execFileSync('aws', args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const work = mkdtempSync(join(tmpdir(), 'marble3-publish-'));

const { positionals, values } = parseArgs({ allowPositionals: true, options: { title: { type: 'string' }, description: { type: 'string' }, update: { type: 'boolean' } } });
const [stage, command, slug, dir] = positionals;
const stack = Object.hasOwn(STAGES, stage ?? '') ? STAGES[stage].stack : null;
if (!stack) throw new Error(`stage: ${Object.keys(STAGES).join(', ')}`);
const outputs = Object.fromEntries(JSON.parse(aws('cloudformation', 'describe-stacks', '--stack-name', stack, '--query', 'Stacks[0].Outputs', '--output', 'json')).map((o) => [o.OutputKey, o.OutputValue]));
const bucket = outputs.GamesBucket;
const site = siteOrigin(stage, outputs);

/** The registry record and its ETag, or null when the slug was never claimed. */
function readEntry(s) {
  const file = join(work, `${s}.json`);
  try {
    const head = JSON.parse(aws('s3api', 'get-object', '--bucket', bucket, '--key', registryKey(s), file));
    return { entry: JSON.parse(readFileSync(file, 'utf8')), etag: head.ETag };
  } catch (e) {
    if (/NoSuchKey|Not Found|404/.test(String(e.stderr))) return null;
    throw e;
  }
}
/** Writes a record only if nobody else did since it was read: `etag` null claims a new slug. */
function writeEntry(entry, etag) {
  const file = join(work, `${entry.slug}.new.json`);
  writeFileSync(file, JSON.stringify(entry, null, 2));
  const condition = etag ? ['--if-match', etag] : ['--if-none-match', '*'];
  try {
    aws('s3api', 'put-object', '--bucket', bucket, '--key', registryKey(entry.slug), '--body', file, '--content-type', 'application/json', ...condition);
  } catch (e) {
    if (/PreconditionFailed|412/.test(String(e.stderr))) throw new Error(`/games/${entry.slug} was claimed or changed by someone else meanwhile`);
    throw e;
  }
}
function putText(key, body, contentType, cache) {
  const file = join(work, key.replaceAll('/', '_'));
  writeFileSync(file, body);
  aws('s3api', 'put-object', '--bucket', bucket, '--key', key, '--body', file, '--content-type', contentType, '--cache-control', cache);
}
function invalidate(distribution, paths) {
  aws('cloudfront', 'create-invalidation', '--distribution-id', distribution, '--paths', ...paths);
}
// CloudFront caches /games/x under the key games-request.js rewrites it to (/games/x/index.html):
// one wildcard covers both, and costs one path.
const invalidateGames = () => invalidate(outputs.SiteDistributionId, ['/games*']);
function writeCatalogue() {
  const keys = JSON.parse(aws('s3api', 'list-objects-v2', '--bucket', bucket, '--prefix', 'registry/', '--query', 'Contents[].Key', '--output', 'json')) ?? [];
  const entries = keys.map((k) => readEntry(k.slice('registry/'.length, -'.json'.length)).entry);
  putText(CATALOGUE_KEY, renderCatalogue({ site, entries }), 'text/html; charset=utf-8', PAGE_CACHE);
  putText(CATALOGUE_JSON_KEY, catalogueJson(entries), 'application/json', PAGE_CACHE);
  return entries;
}

if (command === 'catalogue') {
  const entries = writeCatalogue();
  invalidateGames();
  console.log(`${site}/games lists ${entries.filter((e) => e.state === 'published').length} games`);
} else if (command === 'publish') {
  const problem = slugProblem(slug);
  if (problem) throw new Error(`"${slug}": ${problem}`);
  if (!values.title || !dir || !existsSync(join(dir, 'index.html'))) throw new Error('publish <slug> <dir with index.html> --title <title>');
  const found = readEntry(slug);
  if (found && !values.update) throw new Error(`/games/${slug} is taken: --update replaces its build`);
  const now = new Date().toISOString();
  const build = `${now.replace(/[-:]/g, '').replace(/\..*/, '').toLowerCase()}z-${randomBytes(3).toString('hex')}`;
  const previous = found?.entry.build;
  // The claim comes first: a slug someone else holds stops the publish before any upload.
  if (!found) writeEntry({ slug, state: 'claimed', title: values.title, claimedAt: now }, null);
  const claimed = readEntry(slug);
  aws('s3', 'sync', '--only-show-errors', dir, `s3://${bucket}/${buildPrefix(slug, build)}`, '--cache-control', BUILD_CACHE);
  const entry = { ...claimed.entry, state: 'published', title: values.title, description: values.description ?? claimed.entry.description ?? '', build, publishedAt: claimed.entry.publishedAt ?? now, updatedAt: now };
  writeEntry(entry, claimed.etag);
  putText(pageKey(slug), renderGamePage({ site, playOrigin: outputs.PlayOrigin, game: entry }), 'text/html; charset=utf-8', PAGE_CACHE);
  writeCatalogue();
  // Builds before the previous one go: the previous stays for pages loaded before this publish.
  for (const old of JSON.parse(aws('s3api', 'list-objects-v2', '--bucket', bucket, '--prefix', `builds/${slug}/`, '--delimiter', '/', '--query', 'CommonPrefixes[].Prefix', '--output', 'json')) ?? []) {
    if (![build, previous].includes(old.split('/')[2])) aws('s3', 'rm', '--only-show-errors', '--recursive', `s3://${bucket}/${old}`);
  }
  invalidateGames();
  console.log(`${site}/games/${slug} plays ${outputs.PlayOrigin}/${slug}/${build}/`);
} else if (command === 'unpublish') {
  const found = readEntry(slug);
  if (!found) throw new Error(`/games/${slug} was never published`);
  // The record stays, so the slug is never handed to another game.
  writeEntry({ ...found.entry, state: 'unpublished', unpublishedAt: new Date().toISOString() }, found.etag);
  aws('s3', 'rm', '--only-show-errors', `s3://${bucket}/${pageKey(slug)}`);
  aws('s3', 'rm', '--only-show-errors', '--recursive', `s3://${bucket}/builds/${slug}/`);
  writeCatalogue();
  invalidateGames();
  invalidate(outputs.PlayDistributionId, [`/${slug}/*`]);
  console.log(`${site}/games/${slug} is gone`);
} else {
  throw new Error('command: publish, unpublish or catalogue');
}
