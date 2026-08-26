#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';

import { StaticWebsiteStack } from '../lib/static-website-stack';

/* One stack: the docs/examples site at sge.maomi.ai. The maomi.ai hosted zone is assumed
   to exist (HostedZone.fromLookup) — this repo never creates or manages the zone. The
   whole stack lives in us-east-1, which is also what the CloudFront certificate needs. */
const app = new cdk.App();

new StaticWebsiteStack(app, 'sge-website', {
  domainName: 'sge.maomi.ai',
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION,
  },
});
