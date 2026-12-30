import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { LOGICAL, MIGRATION_SET, PAGES_A, PAGES_AAAA, STACK_SET, WWW, cleanupBatch, isSimple, nextStep, parseArgs, retainedIn, settled, swapBatch, unswapBatch } from '../migrate-www.mjs';
import { STAGES, siteOrigin } from '../stages.mjs';

const rr = (Type, values, extra = {}) => ({ Name: WWW, Type, TTL: 300, ResourceRecords: values.map((Value) => ({ Value })), ...extra });
const cname = rr('CNAME', ['bhirbec.github.io']);
const set = (id, a = PAGES_A, aaaa = PAGES_AAAA) => [rr('A', a, { SetIdentifier: id, Weight: 1 }), rr('AAAA', aaaa, { SetIdentifier: id, Weight: 1 })];
const migration = set(MIGRATION_SET);
const stackSet = set(STACK_SET);
const aliasSet = (DNSName = 'd111.cloudfront.net.', extra = {}) => ['A', 'AAAA'].map((Type) => ({ Name: WWW, Type, SetIdentifier: STACK_SET, Weight: 1, AliasTarget: { HostedZoneId: 'Z2FDTNDATAQYW2', DNSName, EvaluateTargetHealth: false }, ...extra }));
const others = ['ZoneA5DE4B68', 'ApexACFD474A9', 'ApexAAAA29467A76', 'Room4AB29A70', 'CDKMetadata'];
const held = [...others, LOGICAL.a, LOGICAL.aaaa];

describe('nextStep: from what the stack and the zone hold', () => {
  it.each([
    ['the first deployment', { owned: [...others, LOGICAL.cname], records: [cname], retained: false }, 'retain'],
    ['the CNAME retained', { owned: [...others, LOGICAL.cname], records: [cname], retained: true }, 'swap'],
    ['swapped, the stack still naming the retained CNAME', { owned: [...others, LOGICAL.cname], records: migration, retained: true }, 'detach'],
    // A stack that let go of the CNAME before the swap (an older order of these steps).
    ['the stack let go of it', { owned: others, records: [cname] }, 'swap'],
    ['a trailing dot on the CNAME', { owned: others, records: [rr('CNAME', ['bhirbec.github.io.'])] }, 'swap'],
    ['swapped: the migration set answers', { owned: others, records: migration }, 'adopt'],
    ['adopted: both sets answer, the same addresses', { owned: held, records: [...migration, ...stackSet] }, 'cleanup'],
    ['cleaned up', { owned: held, records: stackSet }, 'done'],
    // After `hosting/deploy dns cloudfront`, still done: the values are the stack's business.
    ['on CloudFront', { owned: held, records: aliasSet(), siteDomain: 'd111.cloudfront.net' }, 'done'],
  ])('%s → %s', (_name, state, want) => expect(nextStep({ retained: false, ...state })).toBe(want));

  it.each([
    ['no www record at all', { owned: others, records: [] }],
    ['a CNAME somewhere else', { owned: others, records: [rr('CNAME', ['example.com'])] }],
    // The swap's DELETE names the CNAME as listed: anything but the simple CNAME stops before retain.
    // Detach deletes the CNAME from the zone unless retained: it is not, so stop.
    ['swapped, the stack naming the CNAME without Retain', { owned: [...others, LOGICAL.cname], records: migration, retained: false }],
    ['the stack naming the CNAME, the zone some other records', { owned: [...others, LOGICAL.cname], records: stackSet, retained: true }],
    ['the stack CNAME with a health check', { owned: [...others, LOGICAL.cname], records: [{ ...cname, HealthCheckId: 'h' }] }],
    ['the stack CNAME with another TTL', { owned: [...others, LOGICAL.cname], records: [{ ...cname, TTL: 60 }] }],
    ['an unheld CNAME with a health check', { owned: others, records: [{ ...cname, HealthCheckId: 'h' }] }],
    ['the stack CNAME pointing elsewhere', { owned: [...others, LOGICAL.cname], records: [rr('CNAME', ['example.com'])], retained: true }],
    ['a migration set of other addresses', { owned: others, records: set(MIGRATION_SET, ['192.0.2.1']) }],
    ['a migration set beside the stack\'s of other addresses', { owned: held, records: [...set(MIGRATION_SET, PAGES_A, ['2001:db8::1']), ...stackSet] }],
    ['simple A/AAAA records (not this migration\'s)', { owned: others, records: [rr('A', PAGES_A), rr('AAAA', PAGES_AAAA)] }],
    ['only an A set', { owned: others, records: [migration[0]] }],
    ['one record held', { owned: [...others, LOGICAL.a], records: [...migration, ...stackSet] }],
    ['records held the zone lacks', { owned: held, records: [cname] }],
    ['the stack\'s set without the stack holding it', { owned: others, records: stackSet }],
    ['the migration set while the stack holds records', { owned: held, records: migration }],
    // Cleanup deletes the migration's sets: only when the stack's answer exactly what they do.
    ['the stack\'s set drifted from Pages before cleanup', { owned: held, records: [...migration, ...set(STACK_SET, ['192.0.2.1'])] }],
    ['the stack\'s set with another weight before cleanup', { owned: held, records: [...migration, ...stackSet.map((r) => ({ ...r, Weight: 0 }))] }],
    ['the stack\'s set as an alias before cleanup', { owned: held, records: [...migration, ...stackSet.map((r) => ({ Name: r.Name, Type: r.Type, SetIdentifier: STACK_SET, Weight: 1, AliasTarget: {} }))] }],
    ['a migration set with another TTL', { owned: others, records: migration.map((r) => ({ ...r, TTL: 60 })) }],
    // done only for the stack's sets as it writes them.
    ['the stack\'s set drifted after the migration', { owned: held, records: set(STACK_SET, ['192.0.2.1']) }],
    ['the stack\'s set at weight 0', { owned: held, records: stackSet.map((r) => ({ ...r, Weight: 0 })) }],
    ['the stack\'s set aliasing something else', { owned: held, records: aliasSet('example.s3-website.amazonaws.com.') }],
    ['one Pages set and one alias', { owned: held, records: [stackSet[0], aliasSet()[1]], siteDomain: 'd111.cloudfront.net' }],
    ['aliases of another distribution than prod\'s', { owned: held, records: aliasSet('d999.cloudfront.net.'), siteDomain: 'd111.cloudfront.net' }],
    ['aliases while there is no prod distribution', { owned: held, records: aliasSet() }],
    ['aliases evaluating target health', { owned: held, records: aliasSet().map((r) => ({ ...r, AliasTarget: { ...r.AliasTarget, EvaluateTargetHealth: true } })), siteDomain: 'd111.cloudfront.net' }],
    ['a migration set with a health check', { owned: others, records: migration.map((r) => ({ ...r, HealthCheckId: 'h' })) }],
    ['both CNAME and records held', { owned: [...others, LOGICAL.cname, LOGICAL.a, LOGICAL.aaaa], records: [cname] }],
  ])('stops on %s', (_name, state) => expect(() => nextStep({ retained: false, ...state })).toThrow());
});

describe('isSimple: a record exactly as the stack writes a simple one', () => {
  const room = { Name: 'room.marble3.dev.', Type: 'A', TTL: 300, ResourceRecords: [{ Value: '192.0.2.10' }] };
  it('takes it', () => expect(isSimple(room)).toBe(true));
  it.each([['HealthCheckId', 'h'], ['SetIdentifier', 'x'], ['Weight', 1], ['AliasTarget', {}], ['MultiValueAnswer', true], ['TTL', 60]])('refuses it with %s', (k, v) => expect(isSimple({ ...room, [k]: v })).toBe(false));
});

describe('settled: the stack states a step may start from', () => {
  it.each(['CREATE_COMPLETE', 'UPDATE_COMPLETE', 'IMPORT_COMPLETE', 'UPDATE_ROLLBACK_COMPLETE'])('%s', (st) => expect(settled(st)).toBe(true));
  it.each(['UPDATE_IN_PROGRESS', 'UPDATE_ROLLBACK_FAILED', 'UPDATE_ROLLBACK_IN_PROGRESS', 'ROLLBACK_COMPLETE', 'DELETE_COMPLETE', 'UPDATE_COMPLETE_CLEANUP_IN_PROGRESS'])('not %s', (st) => expect(settled(st)).toBe(false));
});

describe('parseArgs: no option, or exactly one known', () => {
  it.each([[[], 'run'], [['--plan'], 'plan'], [['--state'], 'state'], [['--unswap'], 'unswap']])('%j → %s', (args, want) => expect(parseArgs(args)).toBe(want));
  it.each([[['--plna']], [['--unswap', '--plan']], [['--plan', '--plan']], [['plan']], [['--force']]])('refuses %j', (args) => expect(() => parseArgs(args)).toThrow(/usage/));
});

describe('retainedIn: the deployed template', () => {
  // The shape CloudFormation keeps for a template the legacy synthesizer sent as YAML.
  const yaml = (policy) => `Resources:
  ZoneA5DE4B68:
    Type: AWS::Route53::HostedZone
    DeletionPolicy: Retain
  ${LOGICAL.cname}:
    Type: AWS::Route53::RecordSet
    Properties:
      Name: www.marble3.dev.
      Type: CNAME
${policy}    Metadata:
      aws:cdk:path: marble3-prod-dns/Www/Resource
  Room4AB29A70:
    Type: AWS::Route53::RecordSet
    DeletionPolicy: Retain
Outputs:
  NameServers:
    Value: x
`;
  it('reads Retain in YAML', () => expect(retainedIn(yaml('    UpdateReplacePolicy: Retain\n    DeletionPolicy: Retain\n'), LOGICAL.cname)).toBe(true));
  it('does not take another resource\'s Retain for it', () => expect(retainedIn(yaml(''), LOGICAL.cname)).toBe(false));
  it('a Delete policy is not Retain', () => expect(retainedIn(yaml('    DeletionPolicy: Delete\n'), LOGICAL.cname)).toBe(false));
  it('a missing resource is not retained', () => expect(retainedIn(yaml(''), 'Nope')).toBe(false));
  it('reads JSON text and objects', () => {
    const t = { Resources: { [LOGICAL.cname]: { DeletionPolicy: 'Retain' } } };
    expect(retainedIn(JSON.stringify(t), LOGICAL.cname)).toBe(true);
    expect(retainedIn(t, LOGICAL.cname)).toBe(true);
    expect(retainedIn({ Resources: { [LOGICAL.cname]: {} } }, LOGICAL.cname)).toBe(false);
  });
});

describe('the change batches', () => {
  it('swap: one batch deleting the CNAME exactly as listed, creating the migration set of the same addresses', () => {
    const b = swapBatch(cname);
    expect(b.Changes.map((c) => `${c.Action} ${c.ResourceRecordSet.Type} ${c.ResourceRecordSet.SetIdentifier ?? ''}`)).toEqual(['DELETE CNAME ', `CREATE A ${MIGRATION_SET}`, `CREATE AAAA ${MIGRATION_SET}`]);
    expect(b.Changes[0].ResourceRecordSet).toEqual(cname);
    expect(b.Changes[1].ResourceRecordSet).toEqual(migration[0]);
    expect(b.Changes[2].ResourceRecordSet).toEqual(migration[1]);
    // CREATE, not UPSERT: a record someone else made meanwhile fails the whole batch.
    expect(JSON.stringify(b)).not.toContain('UPSERT');
  });
  it('cleanup: deletes the migration set, exactly as listed, and never the stack\'s', () => {
    const b = cleanupBatch([...stackSet, ...migration]);
    expect(b.Changes.map((c) => c.Action)).toEqual(['DELETE', 'DELETE']);
    expect(b.Changes.map((c) => c.ResourceRecordSet)).toEqual(migration);
  });
  it('unswap: the exact reverse, between swap and adopt only', () => {
    const b = unswapBatch(migration);
    expect(b.Changes.map((c) => `${c.Action} ${c.ResourceRecordSet.Type}`)).toEqual(['DELETE A', 'DELETE AAAA', 'CREATE CNAME']);
    expect(b.Changes.slice(0, 2).map((c) => c.ResourceRecordSet)).toEqual(migration);
    expect(b.Changes[2].ResourceRecordSet).toEqual(cname);
  });
  it.each([
    ['other addresses', set(MIGRATION_SET, ['192.0.2.1'])],
    ['the stack\'s set', stackSet],
    ['both sets', [...migration, ...stackSet]],
    ['simple records', [rr('A', PAGES_A), rr('AAAA', PAGES_AAAA)]],
  ])('unswap refuses %s', (_name, records) => expect(() => unswapBatch(records)).toThrow());
});

describe('stages', () => {
  const deploy = readFileSync(new URL('../deploy', import.meta.url), 'utf8');
  it('hosting/deploy names each stage\'s stack as publish.mjs does', () => {
    for (const [stage, { stack }] of Object.entries(STAGES)) expect(deploy).toMatch(new RegExp(`\\b${stage}( \\| \\w+)?\\) echo ${stack} ;;`));
  });
  it('hosting/deploy checks each stage at the origin publish.mjs writes pages for', () => {
    for (const [stage, { site }] of Object.entries(STAGES)) if (site) expect(deploy).toMatch(new RegExp(`\\b${stage}\\) echo ${site} ;;`));
  });
  it('staging and prod have names of their own; a preview its cloudfront.net name', () => {
    expect(siteOrigin('staging', { SiteDomain: 'd1.cloudfront.net' })).toBe('https://staging.marble3.dev');
    expect(siteOrigin('prod', { SiteDomain: 'd1.cloudfront.net' })).toBe('https://marble3.dev');
    expect(siteOrigin('preview', { SiteDomain: 'd1.cloudfront.net' })).toBe('https://d1.cloudfront.net');
  });
});
