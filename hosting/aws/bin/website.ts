import * as cdk from 'aws-cdk-lib';

import { DnsStack } from '../dns-stack';
import { WebsiteStack } from '../website-stack';

// CloudFront takes its certificates from us-east-1 only, so everything is there. The stacks have
// no file assets and templates under 50 kB, which the legacy synthesizer sends to CloudFormation
// as they are: this region needs no CDK bootstrap.
export const REGION = 'us-east-1';

// The account is whichever the credentials are for; `hosting/deploy` checks that it is Marble3's first.
const account = process.env.CDK_DEFAULT_ACCOUNT;
if (!account) throw new Error('No AWS credentials: run `hosting/deploy`, or pass --profile marble3');
const app = new cdk.App();
const env = { account, region: REGION };
const synthesizer = () => new cdk.LegacyStackSynthesizer();

// `hosting/deploy` passes these: `site` from its command line, the rest read from the stacks.
const on = app.node.tryGetContext('site') ?? 'pages';
const site =
  on === 'cloudfront'
    ? { on, distributionId: app.node.getContext('siteDistributionId'), domainName: app.node.getContext('siteDomain') }
    : { on: 'pages' as const };
const dns = new DnsStack(app, 'marble3-prod-dns', { env, synthesizer: synthesizer(), site, roomAddress: app.node.getContext('roomAddress'), www: app.node.tryGetContext('www') });
new WebsiteStack(app, 'marble3-prod-website', { env, synthesizer: synthesizer(), stage: 'prod', zone: dns.zone });
new WebsiteStack(app, 'marble3-staging-website', { env, synthesizer: synthesizer(), stage: 'staging', zone: dns.zone });
new WebsiteStack(app, 'marble3-preview-website', { env, synthesizer: synthesizer(), stage: 'preview' });
cdk.Tags.of(app).add('Project', 'marble3');
