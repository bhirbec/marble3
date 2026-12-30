import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { LOGICAL, PAGES_A, PAGES_AAAA, WWW, importMapping, nextStep, retainedIn, swapBatch, unswapBatch } from '../migrate-www.mjs';
import { STAGES, siteOrigin } from '../stages.mjs';

const rr = (Type, values, extra = {}) => ({ Name: WWW, Type, TTL: 300, ResourceRecords: values.map((Value) => ({ Value })), ...extra });
const cname = rr('CNAME', ['bhirbec.github.io']);
const pagesA = rr('A', PAGES_A);
const pagesAAAA = rr('AAAA', PAGES_AAAA);
const others = ['ZoneA5DE4B68', 'ApexACFD474A9', 'ApexAAAA29467A76', 'Room4AB29A70', 'CDKMetadata'];

describe('nextStep: from what the stack and the zone hold', () => {
  it.each([
    ['the first deployment', { owned: [...others, LOGICAL.cname], records: [cname], retained: false }, 'retain'],
    ['the CNAME retained', { owned: [...others, LOGICAL.cname], records: [cname], retained: true }, 'detach'],
    ['the stack let go of it', { owned: others, records: [cname], retained: false }, 'swap'],
    ['swapped, not held', { owned: others, records: [pagesA, pagesAAAA], retained: false }, 'import'],
    ['imported', { owned: [...others, LOGICAL.a, LOGICAL.aaaa], records: [pagesA, pagesAAAA], retained: false }, 'done'],
    // After `hosting/deploy dns cloudfront`, still done: the values are the stack's business.
    ['on CloudFront', { owned: [...others, LOGICAL.a, LOGICAL.aaaa], records: [{ Name: WWW, Type: 'A', AliasTarget: {} }, { Name: WWW, Type: 'AAAA', AliasTarget: {} }] }, 'done'],
    ['a trailing dot on the CNAME', { owned: others, records: [rr('CNAME', ['bhirbec.github.io.'])] }, 'swap'],
  ])('%s → %s', (_name, state, want) => expect(nextStep(state)).toBe(want));

  it.each([
    ['no www record at all', { owned: others, records: [] }],
    ['a CNAME somewhere else', { owned: others, records: [rr('CNAME', ['example.com'])] }],
    ['the stack CNAME pointing elsewhere', { owned: [...others, LOGICAL.cname], records: [rr('CNAME', ['example.com'])], retained: true }],
    ['other addresses than Pages', { owned: others, records: [rr('A', ['192.0.2.1']), pagesAAAA] }],
    ['only an A record', { owned: others, records: [pagesA] }],
    ['one record held', { owned: [...others, LOGICAL.a], records: [pagesA, pagesAAAA] }],
    ['records held the zone lacks', { owned: [...others, LOGICAL.a, LOGICAL.aaaa], records: [cname] }],
    ['both CNAME and records held', { owned: [...others, LOGICAL.cname, LOGICAL.a], records: [cname] }],
    ['weighted records', { owned: others, records: [{ ...cname, SetIdentifier: 'x' }] }],
  ])('stops on %s', (_name, state) => expect(() => nextStep({ retained: false, ...state })).toThrow());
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
  it('swap: one batch deleting the CNAME exactly as listed, creating A and AAAA of the same addresses', () => {
    const live = { Name: WWW, Type: 'CNAME', TTL: 300, ResourceRecords: [{ Value: 'bhirbec.github.io' }] };
    const b = swapBatch(live);
    expect(b.Changes.map((c) => `${c.Action} ${c.ResourceRecordSet.Type}`)).toEqual(['DELETE CNAME', 'CREATE A', 'CREATE AAAA']);
    expect(b.Changes[0].ResourceRecordSet).toEqual(live);
    expect(b.Changes[1].ResourceRecordSet).toEqual({ Name: WWW, Type: 'A', TTL: 300, ResourceRecords: PAGES_A.map((Value) => ({ Value })) });
    expect(b.Changes[2].ResourceRecordSet.ResourceRecords.map((r) => r.Value)).toEqual(PAGES_AAAA);
    // CREATE, not UPSERT: a record someone else made meanwhile fails the whole batch.
    expect(JSON.stringify(b)).not.toContain('UPSERT');
  });
  it('unswap: the exact reverse', () => {
    const b = unswapBatch(pagesA, pagesAAAA);
    expect(b.Changes.map((c) => `${c.Action} ${c.ResourceRecordSet.Type}`)).toEqual(['DELETE A', 'DELETE AAAA', 'CREATE CNAME']);
    expect(b.Changes[2].ResourceRecordSet).toEqual(cname);
  });
  it('import: each record by zone, name and type', () =>
    expect(importMapping('Z1')).toEqual({ [LOGICAL.a]: { HostedZoneId: 'Z1', Name: WWW, Type: 'A' }, [LOGICAL.aaaa]: { HostedZoneId: 'Z1', Name: WWW, Type: 'AAAA' } }));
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
