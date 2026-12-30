// Moves www.marble3.dev in the marble3-prod-dns stack from the CNAME of bhirbec.github.io it was
// first deployed with to A and AAAA records of the same addresses, with www answering throughout.
// Run by `hosting/deploy migrate-www`; README.md, step 3, says when.
//
// Why: ACM checks CAA before it issues, and the lookup follows a CNAME. github.io's CAA names
// Let's Encrypt, DigiCert and Sectigo only, so the certificate for marble3.dev and www failed
// (CAA_ERROR) while www was that CNAME. Records of its own end the lookup at marble3.dev, which
// has no CAA.
//
// Why in four steps: CloudFormation cannot change a record's type in place, and Route 53 refuses
// an A record beside a CNAME, so a plain deploy would fail, and two deploys (remove, then add)
// leave www without an answer in between. Instead:
//   retain  the stack's CNAME gets DeletionPolicy Retain (a deploy that changes no record)
//   detach  the stack lets go of it; the CNAME stays and answers (a deploy, no record change)
//   swap    one Route 53 change batch, atomic: delete the CNAME, create A and AAAA
//   import  the stack takes the A and AAAA records over (`cdk import`, no record change)
// Each step is chosen from what the stack and the zone hold now, so a run that stopped anywhere
// is finished by running it again; anything it does not recognise stops it before a change.
//
//   node hosting/migrate-www.mjs            what it would do next, then does every step
//   node hosting/migrate-www.mjs --plan     what it would do next, and nothing else
import { execFileSync } from 'node:child_process';
import { Resolver } from 'node:dns/promises';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const STACK = 'marble3-prod-dns';
export const WWW = 'www.marble3.dev.';
export const PAGES_HOST = 'bhirbec.github.io';
// As in aws/dns-stack.ts (its tests check both lists and the logical ids).
export const PAGES_A = ['185.199.108.153', '185.199.109.153', '185.199.110.153', '185.199.111.153'];
export const PAGES_AAAA = ['2606:50c0:8000::153', '2606:50c0:8001::153', '2606:50c0:8002::153', '2606:50c0:8003::153'];
/** CloudFormation's names for the records: the first deployment's CNAME, and what replaces it. */
export const LOGICAL = { cname: 'Www4AF92A2E', a: 'WwwA1EFC0D36', aaaa: 'WwwAAAA4BB8D3AB' };

const sorted = (xs) => [...xs].sort();
const same = (xs, ys) => JSON.stringify(sorted(xs)) === JSON.stringify(sorted(ys));
const values = (rrset) => (rrset.ResourceRecords ?? []).map((r) => r.Value.replace(/\.$/, ''));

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

/**
 * The next step, from the stack's logical ids, the zone's record sets named www, and whether the
 * deployed template retains the CNAME. Throws on any state the migration did not make.
 */
export function nextStep({ owned, records, retained }) {
  const has = (id) => owned.includes(id);
  const byType = Object.fromEntries(records.map((r) => [r.Type, r]));
  const types = sorted(Object.keys(byType)).join(',');
  if (records.some((r) => r.SetIdentifier)) throw new Error('www has weighted or routed records: not made by this stack');

  if (has(LOGICAL.cname)) {
    if (has(LOGICAL.a) || has(LOGICAL.aaaa)) throw new Error('the stack holds both the www CNAME and A/AAAA records');
    if (types !== 'CNAME' || !same(values(byType.CNAME), [PAGES_HOST])) throw new Error(`the stack's www CNAME is not ${PAGES_HOST} in the zone (${types})`);
    return retained ? 'detach' : 'retain';
  }
  if (types === 'CNAME') {
    if (has(LOGICAL.a) || has(LOGICAL.aaaa)) throw new Error('the stack holds www A/AAAA records the zone does not have');
    if (!same(values(byType.CNAME), [PAGES_HOST])) throw new Error(`www is a CNAME of ${values(byType.CNAME)}, not ${PAGES_HOST}`);
    return 'swap';
  }
  if (types === 'A,AAAA') {
    if (has(LOGICAL.a) && has(LOGICAL.aaaa)) return 'done';
    if (has(LOGICAL.a) || has(LOGICAL.aaaa)) throw new Error('the stack holds one of the www records only');
    if (!same(values(byType.A), PAGES_A) || !same(values(byType.AAAA), PAGES_AAAA)) throw new Error("www's A/AAAA records are not GitHub Pages' addresses");
    return 'import';
  }
  throw new Error(`www has records [${types}]: not a state this migration makes`);
}

/** The atomic swap: Route 53 applies all three changes or none, and a DELETE must match exactly. */
export function swapBatch(cname) {
  const ttl = cname.TTL ?? 300;
  const rrset = (Type, ips) => ({ Name: WWW, Type, TTL: ttl, ResourceRecords: ips.map((Value) => ({ Value })) });
  return {
    Comment: 'marble3 www: CNAME bhirbec.github.io to A/AAAA of the same addresses (hosting/migrate-www.mjs)',
    Changes: [
      { Action: 'DELETE', ResourceRecordSet: { Name: cname.Name, Type: 'CNAME', TTL: cname.TTL, ResourceRecords: cname.ResourceRecords } },
      { Action: 'CREATE', ResourceRecordSet: rrset('A', PAGES_A) },
      { Action: 'CREATE', ResourceRecordSet: rrset('AAAA', PAGES_AAAA) },
    ],
  };
}

/** The reverse of the swap, for while the stack does not hold the records (README.md, rollback). */
export function unswapBatch(a, aaaa) {
  return {
    Comment: 'marble3 www: back to CNAME bhirbec.github.io (hosting/migrate-www.mjs --unswap)',
    Changes: [
      { Action: 'DELETE', ResourceRecordSet: a },
      { Action: 'DELETE', ResourceRecordSet: aaaa },
      { Action: 'CREATE', ResourceRecordSet: { Name: WWW, Type: 'CNAME', TTL: a.TTL ?? 300, ResourceRecords: [{ Value: PAGES_HOST }] } },
    ],
  };
}

/** What `cdk import --resource-mapping` takes: each record by its zone, name and type. */
export const importMapping = (zoneId) => ({
  [LOGICAL.a]: { HostedZoneId: zoneId, Name: WWW, Type: 'A' },
  [LOGICAL.aaaa]: { HostedZoneId: zoneId, Name: WWW, Type: 'AAAA' },
});

// --- Run: everything below talks to AWS. ---

async function main(args) {
  const hosting = dirname(fileURLToPath(import.meta.url));
  const env = { ...process.env, AWS_PROFILE: process.env.AWS_PROFILE ?? 'marble3', AWS_REGION: 'us-east-1', AWS_PAGER: '' };
  const aws = (...a) => JSON.parse(execFileSync('aws', [...a, '--output', 'json'], { env, encoding: 'utf8' }) || 'null');
  const cdk = (...a) => execFileSync(join(hosting, 'deploy'), ['cdk', 'pages', ...a], { env, stdio: 'inherit' });
  const work = mkdtempSync(join(tmpdir(), 'marble3-www-'));

  const stack = aws('cloudformation', 'describe-stacks', '--stack-name', STACK).Stacks[0];
  if (!/_COMPLETE$/.test(stack.StackStatus) || /ROLLBACK|DELETE/.test(stack.StackStatus)) throw new Error(`${STACK} is ${stack.StackStatus}`);
  const zoneId = aws('cloudformation', 'describe-stack-resource', '--stack-name', STACK, '--logical-resource-id', 'ZoneA5DE4B68').StackResourceDetail.PhysicalResourceId;

  const read = () => {
    const owned = aws('cloudformation', 'describe-stack-resources', '--stack-name', STACK).StackResources.map((r) => r.LogicalResourceId);
    const all = aws('route53', 'list-resource-record-sets', '--hosted-zone-id', zoneId, '--start-record-name', WWW, '--max-items', '20').ResourceRecordSets;
    const records = all.filter((r) => r.Name === WWW);
    const retained = owned.includes(LOGICAL.cname) && retainedIn(aws('cloudformation', 'get-template', '--stack-name', STACK, '--template-stage', 'Original').TemplateBody, LOGICAL.cname);
    return { owned, records, retained };
  };

  // Only while the site is on GitHub Pages: the apex must still be Pages' addresses.
  const apex = aws('route53', 'list-resource-record-sets', '--hosted-zone-id', zoneId, '--start-record-name', 'marble3.dev.', '--start-record-type', 'A', '--max-items', '1').ResourceRecordSets[0];
  if (apex?.Name !== 'marble3.dev.' || apex.AliasTarget || !same(values(apex), PAGES_A)) throw new Error('marble3.dev is not on GitHub Pages: migrate www before `hosting/deploy dns cloudfront`');

  // The swap keeps the addresses www resolves to only if bhirbec.github.io has exactly these.
  const resolver = new Resolver();
  resolver.setServers(['1.1.1.1', '8.8.8.8']);
  const [v4, v6] = await Promise.all([resolver.resolve4(PAGES_HOST), resolver.resolve6(PAGES_HOST)]);
  if (!same(v4, PAGES_A) || !same(v6.map((ip) => ip.toLowerCase()), PAGES_AAAA)) throw new Error(`${PAGES_HOST} resolves to ${v4} ${v6}, not the addresses the records would hold`);

  if (args.includes('--unswap')) {
    const { owned, records } = read();
    if (owned.includes(LOGICAL.a) || owned.includes(LOGICAL.aaaa) || owned.includes(LOGICAL.cname)) throw new Error('--unswap is only for while the stack holds no www record');
    const a = records.find((r) => r.Type === 'A');
    const aaaa = records.find((r) => r.Type === 'AAAA');
    if (!a || !aaaa || records.length !== 2) throw new Error('www is not A and AAAA');
    return change(unswapBatch(a, aaaa));
  }

  function change(batch) {
    const file = join(work, 'batch.json');
    writeFileSync(file, JSON.stringify(batch, null, 2));
    console.log(JSON.stringify(batch, null, 2));
    const id = aws('route53', 'change-resource-record-sets', '--hosted-zone-id', zoneId, '--change-batch', `file://${file}`).ChangeInfo.Id;
    execFileSync('aws', ['route53', 'wait', 'resource-record-sets-changed', '--id', id], { env, stdio: 'inherit' });
    console.log(`${id} INSYNC`);
  }

  for (let i = 0; i < 6; i++) {
    const state = read();
    const step = nextStep(state);
    console.log(`www: ${state.records.map((r) => r.Type).join('+') || 'none'}, stack holds [${state.owned.filter((id) => id.startsWith('Www'))}]: next ${step}`);
    if (step === 'done' || args.includes('--plan')) return;
    if (step === 'retain') cdk('deploy', '--exclusively', STACK, '--require-approval', 'never', '-c', 'www=cname-retained');
    if (step === 'detach') {
      // Read again, just before: without Retain, this deploy would delete the CNAME.
      if (!read().retained) throw new Error('the CNAME is not retained: not detaching');
      cdk('deploy', '--exclusively', STACK, '--require-approval', 'never', '-c', 'www=detached');
    }
    if (step === 'swap') change(swapBatch(state.records[0]));
    if (step === 'import') {
      const file = join(work, 'mapping.json');
      writeFileSync(file, JSON.stringify(importMapping(zoneId), null, 2));
      cdk('import', STACK, '--resource-mapping', file);
    }
  }
  throw new Error('no end after six steps');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`migrate-www: ${e.message}`);
    process.exit(1);
  });
}
