import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import * as cdk from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as s3 from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';

const FUNCTIONS = join(__dirname, '..', 'functions');
const GITHUB_REPO = 'bhirbec/marble3';

export interface WebsiteProps extends cdk.StackProps {
  /** `prod` serves marble3.dev and www; `preview` only its cloudfront.net names. */
  stage: 'prod' | 'preview';
  /** The marble3.dev zone, prod only: the certificate is validated in it. */
  zone?: route53.IHostedZone;
}

/**
 * The site and its games: one distribution for marble3.dev, whose /games paths read the games
 * bucket, and one for the play origin, the only place a game's code is served from.
 */
export class WebsiteStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: WebsiteProps) {
    super(scope, id, props);
    const prod = props.stage === 'prod';
    // Prod keeps its buckets if the stack goes; a preview's go with it (`hosting/deploy destroy` empties them).
    const removalPolicy = prod ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY;
    const bucket = (name: string) =>
      new s3.Bucket(this, name, {
        blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
        encryption: s3.BucketEncryption.S3_MANAGED,
        enforceSSL: true,
        removalPolicy,
      });

    // The docs as `npm run build` leaves them. Only `hosting/deploy release` writes here.
    const site = bucket('Site');
    // games/ (the catalogue and each game's page), builds/ (the games' files) and registry/ (one
    // record per slug, never served). Kept apart from the site so a docs release never touches a game.
    const games = bucket('Games');

    const oac = new cloudfront.S3OriginAccessControl(this, 'OriginAccess', { signing: cloudfront.Signing.SIGV4_ALWAYS });
    const fromS3 = (b: s3.IBucket, originPath?: string) => origins.S3BucketOrigin.withBucketDefaults(b, { originPath, originAccessControlId: oac.originAccessControlId });
    const fn = (name: string, file: string) =>
      new cloudfront.Function(this, name, {
        code: cloudfront.FunctionCode.fromInline(readFileSync(join(FUNCTIONS, file), 'utf8')),
        runtime: cloudfront.FunctionRuntime.JS_2_0,
        comment: `${id} ${file}`,
      });

    const domains = prod ? ['marble3.dev', 'www.marble3.dev'] : undefined;
    const certificate =
      prod && props.zone
        ? new acm.Certificate(this, 'Certificate', {
            domainName: 'marble3.dev',
            subjectAlternativeNames: ['www.marble3.dev'],
            validation: acm.CertificateValidation.fromDns(props.zone),
          })
        : undefined;
    if (prod && !certificate) throw new Error('prod needs the marble3.dev zone');

    // What GitHub Pages sent that a browser acts on, and the two headers it did not.
    const siteHeaders = new cloudfront.ResponseHeadersPolicy(this, 'SiteHeaders', {
      corsBehavior: { accessControlAllowOrigins: ['*'], accessControlAllowMethods: ['GET', 'HEAD'], accessControlAllowHeaders: ['*'], accessControlAllowCredentials: false, originOverride: true },
      securityHeadersBehavior: {
        strictTransportSecurity: { accessControlMaxAge: cdk.Duration.days(365), includeSubdomains: false, override: true },
        contentTypeOptions: { override: true },
        referrerPolicy: { referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN, override: true },
      },
    });
    const cached = {
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      // Honours each object's Cache-Control, which the release and the publisher set.
      cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
      compress: true,
    };
    const gamesBehavior: cloudfront.BehaviorOptions = {
      ...cached,
      origin: fromS3(games),
      responseHeadersPolicy: siteHeaders,
      functionAssociations: [{ function: fn('GamesRequest', 'games-request.js'), eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }],
    };
    const siteDistribution = new cloudfront.Distribution(this, 'SiteDistribution', {
      comment: `${id}: marble3.dev`,
      domainNames: domains,
      certificate,
      minimumProtocolVersion: certificate ? cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021 : undefined,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_ALL,
      defaultBehavior: {
        ...cached,
        origin: fromS3(site),
        responseHeadersPolicy: siteHeaders,
        functionAssociations: [{ function: fn('SiteRequest', 'site-request.js'), eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }],
      },
      additionalBehaviors: { '/games': gamesBehavior, '/games/*': gamesBehavior },
      // S3 answers 403 for a key it does not have, as the buckets do not let CloudFront list them.
      errorResponses: [403, 404].map((httpStatus) => ({ httpStatus, responseHttpStatus: 404, responsePagePath: '/404.html', ttl: cdk.Duration.minutes(1) })),
    });

    // A game may only be framed by the site's own pages.
    const frameAncestors = prod ? 'https://marble3.dev https://www.marble3.dev' : `https://${siteDistribution.distributionDomainName}`;
    const playDistribution = new cloudfront.Distribution(this, 'PlayDistribution', {
      comment: `${id}: game builds, an origin of their own`,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_ALL,
      defaultBehavior: {
        ...cached,
        origin: fromS3(games, '/builds'),
        responseHeadersPolicy: new cloudfront.ResponseHeadersPolicy(this, 'PlayHeaders', {
          securityHeadersBehavior: {
            contentSecurityPolicy: { contentSecurityPolicy: `frame-ancestors ${frameAncestors}`, override: true },
            strictTransportSecurity: { accessControlMaxAge: cdk.Duration.days(365), includeSubdomains: false, override: true },
            contentTypeOptions: { override: true },
            referrerPolicy: { referrerPolicy: cloudfront.HeadersReferrerPolicy.NO_REFERRER, override: true },
          },
        }),
        functionAssociations: [{ function: fn('PlayRequest', 'play-request.js'), eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }],
      },
    });

    // Each distribution reads its own keys and nothing else; registry/ is read by neither.
    const read = (b: s3.Bucket, distribution: cloudfront.Distribution, prefix: string) =>
      b.addToResourcePolicy(
        new iam.PolicyStatement({
          principals: [new iam.ServicePrincipal('cloudfront.amazonaws.com')],
          actions: ['s3:GetObject'],
          resources: [b.arnForObjects(`${prefix}*`)],
          conditions: { StringEquals: { 'AWS:SourceArn': this.formatArn({ service: 'cloudfront', region: '', resource: 'distribution', resourceName: distribution.distributionId }) } },
        }),
      );
    read(site, siteDistribution, '');
    read(games, siteDistribution, 'games/');
    read(games, playDistribution, 'builds/');

    // What a publisher (the creator app's server) is allowed: the games bucket and the
    // invalidation of game paths. Nothing of the site, and no game code runs with it.
    const publisher = new iam.ManagedPolicy(this, 'PublisherPolicy', {
      description: `${id}: publish and unpublish games (hosting/CONTRACT.md)`,
      statements: [
        new iam.PolicyStatement({ actions: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'], resources: [games.arnForObjects('games/*'), games.arnForObjects('builds/*'), games.arnForObjects('registry/*')] }),
        new iam.PolicyStatement({ actions: ['s3:ListBucket'], resources: [games.bucketArn] }),
        new iam.PolicyStatement({ actions: ['cloudfront:CreateInvalidation'], resources: [this.distributionArn(siteDistribution), this.distributionArn(playDistribution)] }),
      ],
    });

    // What `hosting/deploy release` needs, for GitHub Actions on main (.github/workflows/website-aws.yml).
    if (prod) {
      const github = new iam.OidcProviderNative(this, 'GitHubOidc', { url: 'https://token.actions.githubusercontent.com', clientIds: ['sts.amazonaws.com'] });
      const deployer = new iam.Role(this, 'GitHubDeployRole', {
        description: `${GITHUB_REPO} main: release the docs to ${id}`,
        maxSessionDuration: cdk.Duration.hours(1),
        assumedBy: new iam.WebIdentityPrincipal(github.oidcProviderArn, {
          StringEquals: { 'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com', 'token.actions.githubusercontent.com:sub': `repo:${GITHUB_REPO}:ref:refs/heads/main` },
        }),
      });
      site.grantReadWrite(deployer);
      site.grantDelete(deployer);
      deployer.addToPolicy(new iam.PolicyStatement({ actions: ['cloudfront:CreateInvalidation', 'cloudfront:GetInvalidation'], resources: [this.distributionArn(siteDistribution)] }));
      deployer.addToPolicy(new iam.PolicyStatement({ actions: ['cloudformation:DescribeStacks'], resources: [this.stackId] }));
      deployer.addToPolicy(new iam.PolicyStatement({ actions: ['iam:ListAccountAliases'], resources: ['*'] }));
      new cdk.CfnOutput(this, 'GitHubDeployRoleArn', { value: deployer.roleArn });
    }

    new cdk.CfnOutput(this, 'SiteBucket', { value: site.bucketName });
    new cdk.CfnOutput(this, 'GamesBucket', { value: games.bucketName });
    new cdk.CfnOutput(this, 'SiteDistributionId', { value: siteDistribution.distributionId });
    new cdk.CfnOutput(this, 'SiteDomain', { value: siteDistribution.distributionDomainName });
    new cdk.CfnOutput(this, 'PlayDistributionId', { value: playDistribution.distributionId });
    new cdk.CfnOutput(this, 'PlayOrigin', { value: `https://${playDistribution.distributionDomainName}` });
    new cdk.CfnOutput(this, 'PublisherPolicyArn', { value: publisher.managedPolicyArn });
  }

  private distributionArn(d: cloudfront.Distribution): string {
    return this.formatArn({ service: 'cloudfront', region: '', resource: 'distribution', resourceName: d.distributionId });
  }
}
