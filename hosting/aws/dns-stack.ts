import * as cdk from 'aws-cdk-lib';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import type { Construct } from 'constructs';

/** GitHub Pages' addresses for an apex domain (docs.github.com, "Managing a custom domain"). */
export const PAGES_A = ['185.199.108.153', '185.199.109.153', '185.199.110.153', '185.199.111.153'];
export const PAGES_AAAA = ['2606:50c0:8000::153', '2606:50c0:8001::153', '2606:50c0:8002::153', '2606:50c0:8003::153'];

export interface DnsProps extends cdk.StackProps {
  /** Who answers for marble3.dev and www: GitHub Pages, as today, or the prod site distribution. */
  site: { on: 'pages' } | { on: 'cloudfront'; distributionId: string; domainName: string };
  /** The room's fixed address, read from marble-pro's stack by `hosting/deploy`. */
  roomAddress: string;
  /**
   * `records` (the default) is the only state to deploy normally. The other two exist for
   * `hosting/deploy migrate-www` alone, which moves the stack from the www CNAME it was first
   * deployed with to the A and AAAA records, without a moment where www does not resolve.
   */
  www?: WwwPhase;
}

/**
 * www as `migrate-www` walks it: `cname-retained` is the first deployment's CNAME, kept if the
 * stack lets go of it; `detached` the stack without any www record (the CNAME answers, then
 * the migration's own A and AAAA sets); `records` the stack with its weighted A and AAAA sets.
 */
export type WwwPhase = 'records' | 'cname-retained' | 'detached';
export const WWW_PHASES: readonly WwwPhase[] = ['records', 'cname-retained', 'detached'];
/** The weighted set the stack's www records are (`migrate-www` uses another for a while). */
export const WWW_SET = 'www';
/** GitHub Pages' name for the site, which www was a CNAME of. */
export const PAGES_HOST = 'bhirbec.github.io';

/**
 * The marble3.dev zone. With `site.on = 'pages'` it answers exactly what GoDaddy's zone answered
 * on 2026-12-30, so moving the name servers changes nothing anyone sees; the site moves later by
 * changing `site` alone, and moves back the same way.
 */
export class DnsStack extends cdk.Stack {
  readonly zone: route53.PublicHostedZone;

  constructor(scope: Construct, id: string, props: DnsProps) {
    super(scope, id, props);
    const zone = (this.zone = new route53.PublicHostedZone(this, 'Zone', { zoneName: 'marble3.dev' }));
    const ttl = cdk.Duration.minutes(5);
    const site = props.site;
    // www is A and AAAA in both modes, never a CNAME. A CA's CAA lookup follows a CNAME, and
    // github.io's CAA names Let's Encrypt, DigiCert and Sectigo only: ACM failed (CAA_ERROR) to
    // certify www while it was a CNAME of bhirbec.github.io. As records of its own, www has no
    // CAA and the lookup goes on to marble3.dev, which has none either. The same names and types
    // in both modes, so moving the site changes their values in place. Weighted, one set at
    // weight 1 (answered as a simple record is), so that `migrate-www` can hold www with a set of
    // its own while this one is created beside it: CloudFormation cannot import a record set.
    const wwwRecords = (a: route53.RecordTarget, aaaa: route53.RecordTarget, recordTtl?: cdk.Duration) => {
      const weighted = { zone, recordName: 'www', ttl: recordTtl, setIdentifier: WWW_SET, weight: 1 };
      new route53.ARecord(this, 'WwwA', { ...weighted, target: a });
      new route53.AaaaRecord(this, 'WwwAAAA', { ...weighted, target: aaaa });
    };

    const www = props.www ?? 'records';
    if (!WWW_PHASES.includes(www)) throw new Error(`www: ${WWW_PHASES.join(', ')}`);
    if (www !== 'records' && site.on !== 'pages') throw new Error('www is migrated while the site is on GitHub Pages');

    if (site.on === 'cloudfront') {
      const distribution = cloudfront.Distribution.fromDistributionAttributes(this, 'Site', site);
      const alias = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));
      new route53.ARecord(this, 'ApexA', { zone, target: alias });
      new route53.AaaaRecord(this, 'ApexAAAA', { zone, target: alias });
      wwwRecords(alias, alias);
    } else {
      new route53.ARecord(this, 'ApexA', { zone, target: route53.RecordTarget.fromIpAddresses(...PAGES_A), ttl });
      new route53.AaaaRecord(this, 'ApexAAAA', { zone, target: route53.RecordTarget.fromIpAddresses(...PAGES_AAAA), ttl });
      if (www === 'records') {
        // The addresses bhirbec.github.io has (`migrate-www` checks): Pages sees the same requests,
        // and still sends www to the apex.
        wwwRecords(route53.RecordTarget.fromIpAddresses(...PAGES_A), route53.RecordTarget.fromIpAddresses(...PAGES_AAAA), ttl);
      } else if (www === 'cname-retained') {
        new route53.CnameRecord(this, 'Www', { zone, recordName: 'www', domainName: PAGES_HOST, ttl }).applyRemovalPolicy(cdk.RemovalPolicy.RETAIN);
      }
    }

    new route53.ARecord(this, 'Room', { zone, recordName: 'room', target: route53.RecordTarget.fromIpAddresses(props.roomAddress), ttl });
    new route53.TxtRecord(this, 'ApexTxt', { zone, values: ['google-site-verification=wkGb7tZefAxFyc5e8AqctsdnLtoG6EqX-gSrCuakFGw'], ttl: cdk.Duration.minutes(10) });
    new route53.TxtRecord(this, 'Dmarc', { zone, recordName: '_dmarc', values: ['v=DMARC1; p=quarantine; adkim=r; aspf=r; rua=mailto:dmarc_rua@onsecureserver.net;'], ttl: cdk.Duration.hours(1) });
    // GitHub's proof that bhirbec owns the domain: keeps anyone else from claiming it for their Pages.
    new route53.TxtRecord(this, 'PagesChallenge', { zone, recordName: '_github-pages-challenge-bhirbec', values: ['d7b3be98b842a4adf07f09885ce018'], ttl: cdk.Duration.minutes(10) });
    new route53.CnameRecord(this, 'DomainConnect', { zone, recordName: '_domainconnect', domainName: '_domainconnect.gd.domaincontrol.com', ttl: cdk.Duration.hours(1) });

    new cdk.CfnOutput(this, 'NameServers', { value: cdk.Fn.join(',', zone.hostedZoneNameServers!) });
  }
}
