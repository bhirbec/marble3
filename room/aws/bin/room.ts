import * as cdk from 'aws-cdk-lib';

import { RoomDnsStack, RoomStack } from '../room-stack';

/** Marble3's AWS account; `--profile marble3` resolves to it. */
export const ACCOUNT = '090847047672';
/** Oregon: 38 ms from the owner's network, against 53 for Ohio and 61 for Virginia, at the same prices. */
export const REGION = 'us-west-2';
export const DOMAIN = 'room.marble3.dev';
export const DNS_STACK = 'marble3-prod-room-dns';
export const ROOM_STACK = 'marble3-prod-room';

const given = process.env.CDK_DEFAULT_ACCOUNT;
if (given && given !== ACCOUNT) {
  throw new Error(`Credentials are for account ${given}, not Marble3's ${ACCOUNT}; use --profile marble3`);
}
const app = new cdk.App();
const env = { account: ACCOUNT, region: REGION };
const dns = new RoomDnsStack(app, DNS_STACK, { env, domain: DOMAIN });
new RoomStack(app, ROOM_STACK, { env, zone: dns.zone });
cdk.Tags.of(app).add('Project', 'marble3');
