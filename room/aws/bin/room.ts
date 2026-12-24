import * as cdk from 'aws-cdk-lib';

import { RoomDnsStack, RoomStack } from '../room-stack';

/** Oregon: 38 ms from the owner's network, against 53 for Ohio and 61 for Virginia, at the same prices. */
export const REGION = 'us-west-2';
export const DOMAIN = 'room.marble3.dev';
export const DNS_STACK = 'marble3-prod-room-dns';
export const ROOM_STACK = 'marble3-prod-room';

// The account is whichever the credentials are for; `room/deploy infra` checks that it is Marble3's first.
const account = process.env.CDK_DEFAULT_ACCOUNT;
if (!account) throw new Error('No AWS credentials: run `room/deploy infra`, or pass --profile marble3');
const app = new cdk.App();
const env = { account, region: REGION };
const dns = new RoomDnsStack(app, DNS_STACK, { env, domain: DOMAIN });
new RoomStack(app, ROOM_STACK, { env, zone: dns.zone });
cdk.Tags.of(app).add('Project', 'marble3');
