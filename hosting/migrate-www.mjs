// Moves www.marble3.dev in the marble3-prod-dns stack from the CNAME of bhirbec.github.io it was
// first deployed with to A and AAAA records of the same addresses, with www answering throughout.
// Run by `hosting/deploy migrate-www`; README.md, step 3, says when.
//
// Why: ACM checks CAA before it issues, and the lookup follows a CNAME. github.io's CAA names
// Let's Encrypt, DigiCert and Sectigo only, so the certificate for marble3.dev and www failed
// (CAA_ERROR) while www was that CNAME. Records of its own end the lookup at marble3.dev, which
// has no CAA.
//
// Why in these steps: CloudFormation cannot change a record's type in place, Route 53 refuses an
// A record beside a CNAME, and CloudFormation cannot import a record set (AWS::Route53::RecordSet
// is not on its import list). A plain deploy would fail, and two deploys (remove, then add) leave
// www without an answer in between. The stack's www records are weighted (one set, weight 1,
// answering as a simple record does), so a second set of the same name and type can stand beside
// them for a while:
//   retain   the stack's CNAME gets DeletionPolicy Retain (a deploy that changes no record)
//   swap     one Route 53 change batch, atomic: delete the CNAME, create weighted A and AAAA
//            of set `migrate-www` with Pages' addresses. The first step Route 53 could refuse
//            (its API reference and guide disagree on several values in one weighted set): if it
//            does, nothing has changed but the Retain
//   detach   the stack lets go of the CNAME it no longer has (a deploy; retained, so no Route 53 call)
//   adopt    a deploy: the stack creates its own weighted A and AAAA (set `www`), the same
//            addresses, beside them
//   cleanup  one change batch, atomic: delete the `migrate-www` sets
// Each step is chosen from what the stack and the zone hold now, so a run that stopped anywhere
// is finished by running it again; anything it does not recognise stops it before a change.
//
//   node hosting/migrate-www.mjs            what it would do next, then does every step
//   node hosting/migrate-www.mjs --plan     what it would do next, and whether its checks pass; no change
//   node hosting/migrate-www.mjs --unswap   back to the CNAME, only from swap until adopt
//   node hosting/migrate-www.mjs --state    the state alone (`done`, a step, or `no-stack`), for
//                                           hosting/deploy's guards; exits 1 on a state it does not know
import { execFileSync } from 'node:child_process';
import { Resolver } from 'node:dns/promises';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const STACK = 'marble3-prod-dns';
export const WWW = 'www.marble3.dev.';
export const PAGES_HOST = 'bhirbec.github.io';
// As in aws/dns-stack.ts (its tests check these against it).
export const PAGES_A = ['185.199.108.153', '185.199.109.153', '185.199.110.153', '185.199.111.153'];
export const PAGES_AAAA = ['2606:50c0:8000::153', '2606:50c0:8001::153', '2606:50c0:8002::153', '2606:50c0:8003::153'];
/** CloudFormation's names for the records: the first deployment's CNAME, and what replaces it. */
export const LOGICAL = { cname: 'Www4AF92A2E', a: 'WwwA1EFC0D36', aaaa: 'WwwAAAA4BB8D3AB' };
/** The stack's weighted set, and the one this migration holds www with for a while. */
export const STACK_SET = 'www';
export const MIGRATION_SET = 'migrate-www';
const TTL = 300;
/** The room, whose record the zone stack also holds (read from marble-pro's stack, as hosting/deploy does). */
const ROOM = 'room.marble3.dev.';
const ROOM_STACK = 'marble3-prod-room';
const ROOM_REGION = 'us-west-2';

const sorted = (xs) => [...xs].sort();
const same = (xs, ys) => JSON.stringify(sorted(xs)) === JSON.stringify(sorted(ys));
const values = (rrset) => (rrset.ResourceRecords ?? []).map((r) => r.Value.replace(/\.$/, '').toLowerCase());
const isPages = (r) => Boolean(r) && !r.AliasTarget && same(values(r), r.Type === 'A' ? PAGES_A : PAGES_AAAA);
/** A weighted set as this migration or the stack writes it on Pages: Pages' addresses, weight 1, 5 minutes. */
const isPagesSet = (r) => isPages(r) && r.Weight === 1 && Number(r.TTL) === TTL && !r.HealthCheckId;

/** CloudFront's alias hosted zone, the same for every distribution. */
export const CLOUDFRONT_ZONE = 'Z2FDTNDATAQYW2';
const bare = (name) => String(name ?? '').toLowerCase().replace(/\.$/, '');
/** A weighted set as the stack writes it on CloudFront: an alias of the prod site distribution, weight 1. */
const isCloudFrontSet = (siteDomain) => (r) =>
  Boolean(siteDomain && r?.AliasTarget) &&
  bare(r.AliasTarget.DNSName) === bare(siteDomain) &&
  r.AliasTarget.HostedZoneId === CLOUDFRONT_ZONE &&
  !r.AliasTarget.EvaluateTargetHealth &&
  r.Weight === 1 &&
  !r.ResourceRecords?.length &&
  !r.HealthCheckId;

/** The stack states a step may start from: settled, including a rollback that completed (a failed adopt). */
export const settled = (status) => /^(CREATE|UPDATE|UPDATE_ROLLBACK|IMPORT)_COMPLETE$/.test(status);

/**
 * A record set exactly as the stack writes a simple one: name, type, TTL and values, and no
 * routing, alias or health check field (any of which a DELETE would also have to name).
 */
export const SIMPLE_FIELDS = ['Name', 'Type', 'TTL', 'ResourceRecords'];
export const isSimple = (r) => Boolean(r) && Object.keys(r).every((k) => SIMPLE_FIELDS.includes(k)) && Number(r.TTL) === TTL;
/** www as the first deployment wrote it: a simple CNAME of bhirbec.github.io, 5 minutes. */
const isPagesCname = (r) => isSimple(r) && same(values(r), [PAGES_HOST]);

/** The arguments: none, or exactly one of these. Anything else stops before any change. */
export function parseArgs(args) {
  if (args.length === 0) return 'run';
  const modes = { '--plan': 'plan', '--state': 'state', '--unswap': 'unswap' };
  if (args.length === 1 && Object.hasOwn(modes, args[0])) return modes[args[0]];
  throw new Error(`usage: migrate-www.mjs [--plan | --state | --unswap], not: ${args.join(' ')}`);
}

/**
 * Whether `template` (get-template's TemplateBody: an object, JSON text or the YAML CloudFormation
 * keeps for a template sent as YAML) gives `logicalId` DeletionPolicy Retain.
 */
export function retainedIn(template, logicalId) {
  let t = template;
  if (typeof t === 'string') {
    try {
      t = JSON.parse(t);
    } catch {
      // YAML: the resource's block runs from its key, two spaces in, to the next key as far in.
      const lines = t.split('\n');
      const start = lines.indexOf(`  ${logicalId}:`);
      if (start < 0) return false;
      const end = lines.findIndex((l, i) => i > start && /^ {0,2}\S/.test(l));
      return lines.slice(start + 1, end < 0 ? undefined : end).some((l) => /^ {4}DeletionPolicy: ["']?Retain["']?\s*$/.test(l));
    }
  }
  return t?.Resources?.[logicalId]?.DeletionPolicy === 'Retain';
}

/** The zone's www record sets by `Type` or `Type/SetIdentifier`. */
const keyed = (records) => Object.fromEntries(records.map((r) => [r.SetIdentifier ? `${r.Type}/${r.SetIdentifier}` : r.Type, r]));
const keysOf = (records) => sorted(Object.keys(keyed(records))).join(',');
const MIGRATION_KEYS = `A/${MIGRATION_SET},AAAA/${MIGRATION_SET}`;
const STACK_KEYS = `A/${STACK_SET},AAAA/${STACK_SET}`;
const BOTH_KEYS = sorted([`A/${MIGRATION_SET}`, `AAAA/${MIGRATION_SET}`, `A/${STACK_SET}`, `AAAA/${STACK_SET}`]).join(',');

/**
 * The next step, from the stack's logical ids, the zone's record sets named www, whether the
 * deployed template retains the CNAME, and the prod site distribution's name (once it exists). Throws on any state the migration did not make.
 */
export function nextStep({ owned, records, retained, siteDomain }) {
  const has = (id) => owned.includes(id);
  const holdsRecords = has(LOGICAL.a) && has(LOGICAL.aaaa);
  if (!holdsRecords && (has(LOGICAL.a) || has(LOGICAL.aaaa))) throw new Error('the stack holds one of the www records only');
  const keys = keysOf(records);
  const by = keyed(records);
  const setIsPages = (name) => {
    if (!isPagesSet(by[`A/${name}`]) || !isPagesSet(by[`AAAA/${name}`])) throw new Error(`the ${name} sets are not GitHub Pages' addresses, weight 1, TTL ${TTL}`);
  };

  if (has(LOGICAL.cname)) {
    if (holdsRecords) throw new Error('the stack holds both the www CNAME and A/AAAA records');
    if (keys === 'CNAME') {
      if (!isPagesCname(by.CNAME)) throw new Error(`the stack's www CNAME is not a simple CNAME of ${PAGES_HOST}, TTL ${TTL}: ${JSON.stringify(by.CNAME)}`);
      return retained ? 'swap' : 'retain';
    }
    // Swapped while the stack still names the (retained) CNAME: letting go of it calls no Route 53.
    if (keys === MIGRATION_KEYS) {
      if (!retained) throw new Error('the stack names a www CNAME the zone no longer has, without Retain: a deploy would fail to delete it');
      setIsPages(MIGRATION_SET);
      return 'detach';
    }
    throw new Error(`the stack names the www CNAME and the zone has [${keys}]`);
  }
  if (keys === 'CNAME') {
    if (holdsRecords) throw new Error('the stack holds www A/AAAA records the zone does not have');
    if (!isPagesCname(by.CNAME)) throw new Error(`www is not a simple CNAME of ${PAGES_HOST}, TTL ${TTL}: ${JSON.stringify(by.CNAME)}`);
    return 'swap';
  }
  if (keys === MIGRATION_KEYS && !holdsRecords) {
    setIsPages(MIGRATION_SET);
    return 'adopt';
  }
  if (keys === BOTH_KEYS && holdsRecords) {
    // The cleanup leaves the stack's sets alone to answer: they must answer what these did.
    setIsPages(MIGRATION_SET);
    setIsPages(STACK_SET);
    return 'cleanup';
  }
  // The stack's own sets, as it writes them: on Pages, or (after `hosting/deploy dns cloudfront`)
  // aliases of a CloudFront distribution, weight 1 either way.
  if (keys === STACK_KEYS && holdsRecords) {
    const ours = [by[`A/${STACK_SET}`], by[`AAAA/${STACK_SET}`]];
    if (ours.every(isPagesSet) || ours.every(isCloudFrontSet(siteDomain))) return 'done';
    throw new Error(`the stack's www sets are neither GitHub Pages' addresses nor CloudFront aliases at weight 1`);
  }
  throw new Error(`www has records [${keys}] and the stack ${holdsRecords ? 'holds' : 'does not hold'} A/AAAA: not a state this migration makes`);
}

const migrationSet = (Type, ips) => ({ Name: WWW, Type, SetIdentifier: MIGRATION_SET, Weight: 1, TTL, ResourceRecords: ips.map((Value) => ({ Value })) });

/** The swap: Route 53 applies all three changes or none, and a DELETE must match exactly. */
export function swapBatch(cname) {
  return {
    Comment: 'marble3 www: CNAME bhirbec.github.io to A/AAAA of the same addresses (hosting/migrate-www.mjs)',
    Changes: [
      // Exactly as listed (nextStep has checked it is the simple CNAME), so Route 53 matches it.
      { Action: 'DELETE', ResourceRecordSet: cname },
      // CREATE, not UPSERT: a record someone else made meanwhile fails the whole batch.
      { Action: 'CREATE', ResourceRecordSet: migrationSet('A', PAGES_A) },
      { Action: 'CREATE', ResourceRecordSet: migrationSet('AAAA', PAGES_AAAA) },
    ],
  };
}

/** The cleanup, once the stack's sets answer beside them: the migration's sets, exactly as listed. */
export function cleanupBatch(records) {
  const by = keyed(records);
  return {
    Comment: 'marble3 www: the stack answers for www; remove the migration sets (hosting/migrate-www.mjs)',
    Changes: [`A/${MIGRATION_SET}`, `AAAA/${MIGRATION_SET}`].map((k) => ({ Action: 'DELETE', ResourceRecordSet: by[k] })),
  };
}

/** The reverse of the swap, for while only the migration's sets answer (README.md, rollback). */
export function unswapBatch(records) {
  const step = nextStep({ owned: [], records });
  if (step !== 'adopt') throw new Error('--unswap is only for between swap and adopt, with the migration sets alone answering');
  const by = keyed(records);
  return {
    Comment: 'marble3 www: back to CNAME bhirbec.github.io (hosting/migrate-www.mjs --unswap)',
    Changes: [
      { Action: 'DELETE', ResourceRecordSet: by[`A/${MIGRATION_SET}`] },
      { Action: 'DELETE', ResourceRecordSet: by[`AAAA/${MIGRATION_SET}`] },
      { Action: 'CREATE', ResourceRecordSet: { Name: WWW, Type: 'CNAME', TTL, ResourceRecords: [{ Value: PAGES_HOST }] } },
    ],
  };
}

// --- Run: everything below talks to AWS. ---

async function main(args) {
  const mode = parseArgs(args);
  const hosting = dirname(fileURLToPath(import.meta.url));
  const env = { ...process.env, AWS_PROFILE: process.env.AWS_PROFILE ?? 'marble3', AWS_REGION: 'us-east-1', AWS_PAGER: '' };
  const aws = (...a) => JSON.parse(execFileSync('aws', [...a, '--output', 'json'], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || 'null');
  const cdk = (...a) => execFileSync(join(hosting, 'deploy'), ['cdk', 'pages', ...a], { env, stdio: 'inherit' });
  let work;

  let stack;
  try {
    stack = aws('cloudformation', 'describe-stacks', '--stack-name', STACK).Stacks[0];
  } catch (e) {
    // No zone stack: a first `hosting/deploy dns` creates it with the records as they are now.
    if (mode === 'state' && /does not exist/.test(String(e.stderr))) return console.log('no-stack');
    throw e;
  }
  if (!settled(stack.StackStatus)) throw new Error(`${STACK} is ${stack.StackStatus}`);
  const zoneId = aws('cloudformation', 'describe-stack-resource', '--stack-name', STACK, '--logical-resource-id', 'ZoneA5DE4B68').StackResourceDetail.PhysicalResourceId;

  // The prod site distribution's name, once its stack has one (aliases of anything else are not done).
  const siteDomain = () => {
    try {
      return aws('cloudformation', 'describe-stacks', '--stack-name', 'marble3-prod-website').Stacks[0].Outputs?.find((o) => o.OutputKey === 'SiteDomain')?.OutputValue;
    } catch (e) {
      if (/does not exist/.test(String(e.stderr))) return undefined;
      throw e;
    }
  };
  const read = () => {
    const owned = aws('cloudformation', 'describe-stack-resources', '--stack-name', STACK).StackResources.map((r) => r.LogicalResourceId);
    const records = aws('route53', 'list-resource-record-sets', '--hosted-zone-id', zoneId, '--start-record-name', WWW, '--max-items', '20').ResourceRecordSets.filter((r) => r.Name === WWW);
    const retained = owned.includes(LOGICAL.cname) && retainedIn(aws('cloudformation', 'get-template', '--stack-name', STACK, '--template-stage', 'Original').TemplateBody, LOGICAL.cname);
    return { owned, records, retained, siteDomain: siteDomain() };
  };
  function change(batch) {
    work ??= mkdtempSync(join(tmpdir(), 'marble3-www-'));
    const file = join(work, 'batch.json');
    writeFileSync(file, JSON.stringify(batch, null, 2));
    console.log(JSON.stringify(batch, null, 2));
    const id = aws('route53', 'change-resource-record-sets', '--hosted-zone-id', zoneId, '--change-batch', `file://${file}`).ChangeInfo.Id;
    execFileSync('aws', ['route53', 'wait', 'resource-record-sets-changed', '--id', id], { env, stdio: 'inherit' });
    console.log(`${id} INSYNC`);
  }

  // The state first: a finished migration is `done` whatever the site is on since.
  const first = read();
  const firstStep = nextStep(first);
  if (mode === 'state') return console.log(firstStep);
  console.log(`www: [${keysOf(first.records) || 'none'}], stack holds [${first.owned.filter((id) => id.startsWith('Www'))}]: next ${firstStep}`);
  if (mode === 'unswap' && !['detach', 'adopt'].includes(firstStep)) throw new Error(`--unswap is only for between swap and adopt, and www is at ${firstStep}`);
  if (firstStep === 'done') return;

  // Every step changes www on the premise that the site is on GitHub Pages: the apex A and AAAA
  // must still be Pages' addresses, and bhirbec.github.io must resolve to exactly them. And a
  // deploy here must change www alone: the room's address it is given must be the zone's already.
  // Checked again before each step, as a step can take minutes.
  const resolver = new Resolver();
  resolver.setServers(['1.1.1.1', '8.8.8.8']);
  async function preflight() {
    const apex = aws('route53', 'list-resource-record-sets', '--hosted-zone-id', zoneId, '--start-record-name', 'marble3.dev.', '--start-record-type', 'A', '--max-items', '2').ResourceRecordSets;
    const apexOf = (type) => apex.find((r) => r.Name === 'marble3.dev.' && r.Type === type);
    if (!isPages(apexOf('A')) || !isPages(apexOf('AAAA'))) throw new Error('marble3.dev is not on GitHub Pages: migrate www before `hosting/deploy dns cloudfront`');
    const [v4, v6] = await Promise.all([resolver.resolve4(PAGES_HOST), resolver.resolve6(PAGES_HOST)]);
    if (!same(v4, PAGES_A) || !same(v6.map((ip) => ip.toLowerCase()), PAGES_AAAA)) throw new Error(`${PAGES_HOST} resolves to ${v4} ${v6}, not the addresses the records would hold`);
    const roomOutput = aws('cloudformation', 'describe-stacks', '--region', ROOM_REGION, '--stack-name', ROOM_STACK).Stacks[0].Outputs.find((o) => o.OutputKey === 'PublicIp')?.OutputValue;
    const room = aws('route53', 'list-resource-record-sets', '--hosted-zone-id', zoneId, '--start-record-name', ROOM, '--start-record-type', 'A', '--max-items', '1').ResourceRecordSets[0];
    // As the stack writes it (dns-stack.ts): one address, 5 minutes, simple routing.
    if (!/^[0-9.]+$/.test(roomOutput ?? '') || room?.Name !== ROOM || room.Type !== 'A' || !isSimple(room) || !same(values(room), [roomOutput])) {
      throw new Error(`room.marble3.dev is [${room ? `${values(room)} TTL ${room.TTL}` : 'none'}] but the stack would write ${roomOutput} TTL ${TTL}: a deploy would change it, so not migrating`);
    }
    // The deploys of this run synthesize with exactly the address checked here.
    env.MARBLE3_ROOM_ADDRESS = roomOutput;
  }
  // `--plan` too, so that it says whether a run would be refused (it reads, it changes nothing).
  await preflight();
  if (mode === 'plan') return console.log('preflight ok: the apex and bhirbec.github.io are Pages\' addresses, room is as its stack says');

  if (mode === 'unswap') {
    // The stack may still name the retained CNAME (before detach): the unswap gives it back its record.
    if ([LOGICAL.a, LOGICAL.aaaa].some((id) => first.owned.includes(id))) throw new Error('--unswap is only for while the stack holds no www A/AAAA record');
    return change(unswapBatch(first.records));
  }

  for (let i = 0; i < 7; i++) {
    const state = i ? read() : first;
    const step = i ? nextStep(state) : firstStep;
    if (i) console.log(`www: [${keysOf(state.records) || 'none'}], stack holds [${state.owned.filter((id) => id.startsWith('Www'))}]: next ${step}`);
    if (step === 'done') return;
    if (i) await preflight();
    if (step === 'retain') cdk('deploy', '--exclusively', STACK, '--require-approval', 'never', '-c', 'www=cname-retained');
    if (step === 'swap') {
      // Read again, just before: the detach that follows relies on Retain.
      if (state.owned.includes(LOGICAL.cname) && !read().retained) throw new Error('the CNAME is not retained: not swapping');
      change(swapBatch(state.records[0]));
    }
    if (step === 'detach') {
      // Read again, just before: without Retain, this deploy would try to delete the CNAME.
      if (!read().retained) throw new Error('the CNAME is not retained: not detaching');
      cdk('deploy', '--exclusively', STACK, '--require-approval', 'never', '-c', 'www=detached');
    }
    // If CloudFormation cannot create its sets, it rolls back to `detached`; the migration's sets answer meanwhile.
    if (step === 'adopt') cdk('deploy', '--exclusively', STACK, '--require-approval', 'never');
    if (step === 'cleanup') change(cleanupBatch(state.records));
  }
  throw new Error('no end after seven steps');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`migrate-www: ${e.message}`);
    process.exit(1);
  });
}
