import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as s3 from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';

// Amazon Linux 2023.12.20261219.0, arm64, kernel 6.18: what the public parameter
// /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64 gave on 2026-12-23.
// Pinned, because a newer image would replace the instance on the next deploy.
const IMAGE = { 'us-west-2': 'ami-0d89a552bc82e5bc8' };

/**
 * The hosted zone of the room's own name. It is a stack of its own so that the instance can be
 * rebuilt without changing the four name servers GoDaddy delegates the name to.
 */
export class RoomDnsStack extends cdk.Stack {
  readonly zone: route53.PublicHostedZone;

  constructor(scope: Construct, id: string, props: cdk.StackProps & { domain: string }) {
    super(scope, id, props);
    this.zone = new route53.PublicHostedZone(this, 'Zone', { zoneName: props.domain });
    new cdk.CfnOutput(this, 'NameServers', { value: cdk.Fn.join(',', this.zone.hostedZoneNameServers!) });
  }
}

/** One small instance with a fixed address, reached by Systems Manager only, and the bucket its releases come from. */
export class RoomStack extends cdk.Stack {
  // One zone, named here: asking the account for its zones would write its number into cdk.context.json.
  get availabilityZones(): string[] {
    return [`${this.region}a`];
  }

  constructor(scope: Construct, id: string, props: cdk.StackProps & { zone: route53.IPublicHostedZone }) {
    super(scope, id, props);

    // One public subnet and no NAT gateway: nothing here is billed but the instance and its address.
    const vpc = new ec2.Vpc(this, 'Vpc', {
      ipAddresses: ec2.IpAddresses.cidr('10.90.0.0/24'),
      maxAzs: 1,
      natGateways: 0,
      subnetConfiguration: [{ name: 'public', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 26 }],
    });

    const releases = new s3.Bucket(this, 'Releases', {
      bucketName: `marble3-prod-room-releases-${this.account}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    const role = new iam.Role(this, 'HostRole', {
      assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
      // Systems Manager is the only way in: no SSH key, no port 22.
      managedPolicies: [iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore')],
    });
    releases.grantRead(role);

    const web = new ec2.SecurityGroup(this, 'Web', { vpc, description: 'The room: HTTPS, and HTTP for the certificate and the redirect' });
    web.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443));
    web.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80));

    const userData = ec2.UserData.forLinux();
    // Half a gigabyte of memory: swap keeps a burst from killing the room. All other setup is the release's install.sh.
    userData.addCommands(
      'dd if=/dev/zero of=/swapfile bs=1M count=1024 status=none',
      'chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile',
      "echo '/swapfile none swap sw 0 0' >> /etc/fstab",
    );

    const host = new ec2.Instance(this, 'Host', {
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      // Two Graviton vCPUs at a 5% baseline each and 0.5 GiB: the room measured uses a fraction of both.
      instanceType: new ec2.InstanceType('t4g.nano'),
      // Standard credits: a busy room slows down instead of running up a bill.
      creditSpecification: ec2.CpuCredits.STANDARD,
      machineImage: ec2.MachineImage.genericLinux(IMAGE),
      blockDevices: [{ deviceName: '/dev/xvda', volume: ec2.BlockDeviceVolume.ebs(8, { volumeType: ec2.EbsDeviceVolumeType.GP3, encrypted: true }) }],
      role,
      securityGroup: web,
      requireImdsv2: true,
      userData,
    });

    // An address that survives a stop or a rebuild of the instance, so the record never changes.
    const address = new ec2.CfnEIP(this, 'Address', { domain: 'vpc' });
    new ec2.CfnEIPAssociation(this, 'AddressOfHost', { allocationId: address.attrAllocationId, instanceId: host.instanceId });
    new route53.ARecord(this, 'Name', {
      zone: props.zone,
      target: route53.RecordTarget.fromIpAddresses(address.attrPublicIp),
      ttl: cdk.Duration.minutes(5),
    });

    new cdk.CfnOutput(this, 'InstanceId', { value: host.instanceId });
    new cdk.CfnOutput(this, 'PublicIp', { value: address.attrPublicIp });
    new cdk.CfnOutput(this, 'ReleasesBucket', { value: releases.bucketName });
  }
}
