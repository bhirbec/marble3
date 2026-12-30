// The stacks as CloudFormation will see them: `npm test` here (CI runs it after the typecheck).
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';

import { DnsStack, PAGES_A, PAGES_AAAA, PAGES_HOST, WWW_SET, type WwwPhase } from '../dns-stack';
import { DOMAINS, WebsiteStack } from '../website-stack';

const env = { account: '111111111111', region: 'us-east-1' };
const cloudfrontSite = { on: 'cloudfront' as const, distributionId: 'E1EXAMPLE', domainName: 'd111.cloudfront.net' };
type Site = { on: 'pages' } | typeof cloudfrontSite;

function app(site: Site = { on: 'pages' }, www?: WwwPhase) {
  const a = new cdk.App();
  const synthesizer = () => new cdk.LegacyStackSynthesizer();
  const dns = new DnsStack(a, 'marble3-prod-dns', { env, synthesizer: synthesizer(), site, roomAddress: '192.0.2.10', www });
  const prod = new WebsiteStack(a, 'marble3-prod-website', { env, synthesizer: synthesizer(), stage: 'prod', zone: dns.zone });
  const staging = new WebsiteStack(a, 'marble3-staging-website', { env, synthesizer: synthesizer(), stage: 'staging', zone: dns.zone });
  const preview = new WebsiteStack(a, 'marble3-preview-website', { env, synthesizer: synthesizer(), stage: 'preview' });
  return { dns: Template.fromStack(dns).toJSON(), prod: Template.fromStack(prod).toJSON(), staging: Template.fromStack(staging).toJSON(), preview: Template.fromStack(preview).toJSON() };
}

type Res = { Type: string; Properties: Record<string, any>; DeletionPolicy?: string };
const resources = (t: any): Record<string, Res> => t.Resources;
const records = (t: any) => Object.entries(resources(t)).filter(([, r]) => r.Type === 'AWS::Route53::RecordSet');
const named = (t: any, name: string) => records(t).filter(([, r]) => r.Properties.Name === name);
const withoutWww = (t: any) => Object.fromEntries(Object.entries(resources(t)).filter(([, r]) => r.Properties?.Name !== 'www.marble3.dev.'));
const only = (t: any, type: string) => Object.values(resources(t)).filter((r) => r.Type === type);

// What migrate-www.mjs relies on, read from it so the two cannot drift apart.
const migrate = readFileSync(join(__dirname, '..', '..', 'migrate-www.mjs'), 'utf8');
const LOGICAL = JSON.parse(migrate.match(/export const LOGICAL = (\{[^}]+\})/)![1].replace(/(\w+):/g, '"$1":').replace(/'/g, '"'));
const list = (name: string) => JSON.parse(migrate.match(new RegExp(`export const ${name} = (\\[[^\\]]+\\])`))![1].replace(/'/g, '"'));

describe('www: never a CNAME, so ACM can certify it (CAA)', () => {
  for (const site of [{ on: 'pages' as const }, cloudfrontSite]) {
    it(`${site.on}: weighted A and AAAA of the stack's set, under the ids migrate-www reads`, () => {
      const www = named(app(site).dns, 'www.marble3.dev.');
      assert.deepEqual(www.map(([id, r]) => [id, r.Properties.Type, r.Properties.SetIdentifier, r.Properties.Weight]).sort(), [
        [LOGICAL.a, 'A', WWW_SET, 1],
        [LOGICAL.aaaa, 'AAAA', WWW_SET, 1],
      ]);
      // Not the set migrate-www holds www with while the stack's is created.
      assert.match(migrate, new RegExp(`STACK_SET = '${WWW_SET}'`));
      assert.doesNotMatch(migrate, new RegExp(`MIGRATION_SET = '${WWW_SET}'`));
    });
  }
  it('pages: the addresses bhirbec.github.io has, as migrate-www checks', () => {
    const www = Object.fromEntries(named(app().dns, 'www.marble3.dev.').map(([, r]) => [r.Properties.Type, r.Properties]));
    assert.deepEqual(www.A.ResourceRecords, PAGES_A);
    assert.deepEqual(www.AAAA.ResourceRecords, PAGES_AAAA);
    assert.equal(www.A.TTL, '300');
    assert.deepEqual(list('PAGES_A'), PAGES_A);
    assert.deepEqual(list('PAGES_AAAA'), PAGES_AAAA);
    assert.match(migrate, new RegExp(`PAGES_HOST = '${PAGES_HOST}'`));
  });
  it('cloudfront: www and the apex alias the prod distribution', () => {
    const t = app(cloudfrontSite).dns;
    for (const name of ['www.marble3.dev.', 'marble3.dev.']) {
      const aliases = named(t, name).filter(([, r]) => r.Properties.AliasTarget);
      assert.deepEqual(aliases.map(([, r]) => [r.Properties.Type, r.Properties.AliasTarget.DNSName]).sort(), [['A', 'd111.cloudfront.net'], ['AAAA', 'd111.cloudfront.net']]);
    }
  });
  it('moving the site changes values only: the same record ids and types in both modes', () => {
    const ids = (t: any) => records(t).map(([id, r]) => `${id} ${r.Properties.Type}`).sort();
    assert.deepEqual(ids(app().dns), ids(app(cloudfrontSite).dns));
  });
  it('no CNAME in any stack for a name a certificate covers', () => {
    const t = app();
    const certified = new Set([...Object.values(DOMAINS).flat()].filter(Boolean).map((d) => `${d}.`));
    for (const stack of Object.values(t)) {
      for (const [id, r] of records(stack)) assert.ok(!(r.Properties.Type === 'CNAME' && certified.has(r.Properties.Name)), `${id} ${r.Properties.Name}`);
    }
  });
});

describe('migrate-www phases', () => {
  it('cname-retained: the first deployment\'s CNAME, retained, and nothing else changed', () => {
    const t = app({ on: 'pages' }, 'cname-retained').dns;
    const www = named(t, 'www.marble3.dev.');
    assert.equal(www.length, 1);
    const [id, r] = www[0];
    assert.equal(id, LOGICAL.cname);
    assert.deepEqual(r.Properties.ResourceRecords, [PAGES_HOST]);
    assert.equal(r.Properties.Type, 'CNAME');
    assert.equal(r.Properties.TTL, '300');
    assert.equal(r.DeletionPolicy, 'Retain');
    assert.deepEqual(withoutWww(t), withoutWww(app().dns));
  });
  it('detached: no www record, and nothing else changed', () => {
    const t = app({ on: 'pages' }, 'detached').dns;
    assert.equal(named(t, 'www.marble3.dev.').length, 0);
    assert.deepEqual(resources(t), withoutWww(app().dns));
    assert.deepEqual(t.Outputs, app().dns.Outputs);
  });
  it('only while the site is on GitHub Pages, and only known phases', () => {
    assert.throws(() => app(cloudfrontSite, 'detached'), /GitHub Pages/);
    assert.throws(() => app({ on: 'pages' }, 'cname' as WwwPhase), /www:/);
  });
});

describe('stages', () => {
  const t = app();
  const cert = (s: any) => only(s, 'AWS::CertificateManager::Certificate').map((c) => [c.Properties.DomainName, ...(c.Properties.SubjectAlternativeNames ?? [])]);
  const aliases = (s: any) => only(s, 'AWS::CloudFront::Distribution').map((d) => d.Properties.DistributionConfig.Aliases);
  const csp = (s: any) => only(s, 'AWS::CloudFront::ResponseHeadersPolicy').map((p) => p.Properties.ResponseHeadersPolicyConfig.SecurityHeadersConfig?.ContentSecurityPolicy?.ContentSecurityPolicy).filter(Boolean);
  const robots = (s: any) => only(s, 'AWS::CloudFront::ResponseHeadersPolicy').flatMap((p) => p.Properties.ResponseHeadersPolicyConfig.CustomHeadersConfig?.Items ?? []);
  const tls = (s: any) => only(s, 'AWS::CloudFront::Distribution').map((d) => d.Properties.DistributionConfig.ViewerCertificate?.MinimumProtocolVersion);

  it('prod: marble3.dev and www, as before', () => {
    assert.deepEqual(cert(t.prod), [['marble3.dev', 'www.marble3.dev']]);
    assert.deepEqual(aliases(t.prod), [['marble3.dev', 'www.marble3.dev'], undefined]);
    assert.deepEqual(csp(t.prod), ['frame-ancestors https://marble3.dev https://www.marble3.dev']);
    assert.deepEqual(robots(t.prod), []);
    assert.deepEqual(tls(t.prod), ['TLSv1.2_2021', undefined]);
    assert.equal(only(t.prod, 'AWS::Route53::RecordSet').length, 0);
    assert.ok(only(t.prod, 'AWS::S3::Bucket').every((b: any) => b.DeletionPolicy === 'Retain'));
  });
  it('staging: its own name, certificate, records and data; never indexed', () => {
    assert.deepEqual(cert(t.staging), [['staging.marble3.dev']]);
    assert.deepEqual(aliases(t.staging), [['staging.marble3.dev'], undefined]);
    assert.deepEqual(csp(t.staging), ['frame-ancestors https://staging.marble3.dev']);
    assert.deepEqual(robots(t.staging), [{ Header: 'X-Robots-Tag', Value: 'noindex', Override: true }]);
    assert.deepEqual(tls(t.staging), ['TLSv1.2_2021', undefined]);
    const recs = only(t.staging, 'AWS::Route53::RecordSet');
    assert.deepEqual(recs.map((r) => [r.Properties.Name, r.Properties.Type, Object.keys(r.Properties.AliasTarget.DNSName)[0]]).sort(), [
      ['staging.marble3.dev.', 'A', 'Fn::GetAtt'],
      ['staging.marble3.dev.', 'AAAA', 'Fn::GetAtt'],
    ]);
    assert.ok(only(t.staging, 'AWS::S3::Bucket').every((b: any) => b.DeletionPolicy === 'Delete'));
    // Released by hand: the GitHub deploy role (and the account's one OIDC provider) are prod's.
    assert.equal(only(t.staging, 'AWS::IAM::Role').length, 0);
    assert.equal(only(t.staging, 'AWS::IAM::OIDCProvider').length, 0);
    // Its publisher writes its own games bucket and invalidates its own distributions only.
    const [policy] = only(t.staging, 'AWS::IAM::ManagedPolicy');
    const text = JSON.stringify(policy.Properties.PolicyDocument);
    assert.ok(!/marble3-prod|ImportValue/.test(text), text);
  });
  it('the zone stack does not change for staging: one export, prod and staging import it', () => {
    assert.deepEqual(Object.keys(app().dns.Outputs).sort(), Object.keys(app(cloudfrontSite).dns.Outputs).sort());
    const imports = (s: any) => JSON.stringify(s).match(/marble3-prod-dns:ExportsOutput[\w]+/g) ?? [];
    assert.deepEqual([...new Set(imports(t.staging))], [...new Set(imports(t.prod))]);
  });
  it('prod: the deploy role trusts main of this repository only, by its immutable subject', () => {
    const [role] = only(t.prod, 'AWS::IAM::Role').filter((r: any) => JSON.stringify(r.Properties.AssumeRolePolicyDocument).includes('AssumeRoleWithWebIdentity'));
    const [statement] = role.Properties.AssumeRolePolicyDocument.Statement;
    assert.deepEqual(statement.Condition, {
      StringEquals: {
        'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
        'token.actions.githubusercontent.com:sub': 'repo:bhirbec@1250451/marble3@1347201776:ref:refs/heads/main',
      },
    });
  });
  it('preview: its cloudfront.net names only, as before', () => {
    assert.deepEqual(cert(t.preview), []);
    assert.deepEqual(aliases(t.preview), [undefined, undefined]);
    assert.deepEqual(robots(t.preview), []);
    assert.equal(only(t.preview, 'AWS::Route53::RecordSet').length, 0);
  });
  it('a stage with names needs the zone', () => {
    assert.throws(() => new WebsiteStack(new cdk.App(), 'x', { env, stage: 'staging' }), /needs the marble3.dev zone/);
  });
});
