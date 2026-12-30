import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import * as cdk from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as s3 from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';

const FUNCTIONS = join(__dirname, '..', 'functions');
const GITHUB_REPO = 'bhirbec/marble3';
/**
 * The OIDC subject GitHub sends for a job on main. The repository uses GitHub's immutable subject
 * (`gh api repos/bhirbec/marble3/actions/oidc/customization/sub`: use_immutable_subject), which names
 * the owner and repository by name@id, so a renamed or re-created repository of the same name is
 * not trusted. The plain `repo:bhirbec/marble3:ref:...` form is never sent: AWS refused it.
 */
export const GITHUB_MAIN_SUBJECT = 'repo:bhirbec@1250451/marble3@1347201776:ref:refs/heads/main';

export type Stage = 'prod' | 'staging' | 'preview';

/**
 * The names each stage's site answers for. `prod` is marble3.dev (www redirects to it); `staging`
 * is staging.marble3.dev, the same site and games on data of its own, for what is tried before
 * prod (the creator app's publisher, first); `preview` has only its cloudfront.net name.
 */
export const DOMAINS: Record<Stage, string[] | undefined> = {
  prod: ['marble3.dev', 'www.marble3.dev'],
  staging: ['staging.marble3.dev'],
  preview: undefined,
};

export interface WebsiteProps extends cdk.StackProps {
  stage: Stage;
  /** The marble3.dev zone, for a stage with names: the certificate is validated in it. */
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
    const domains = DOMAINS[props.stage];
    // Prod keeps its buckets if the stack goes; staging's and a preview's go with it (`hosting/deploy destroy` empties them).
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

    if (domains && !props.zone) throw new Error(`${props.stage} needs the marble3.dev zone`);
    // Validated in the zone. None of these names may be a CNAME when ACM issues or renews: the
    // CAA lookup would follow it (see dns-stack.ts).
    const certificate =
      domains && props.zone
        ? new acm.Certificate(this, 'Certificate', {
            domainName: domains[0],
            subjectAlternativeNames: domains.length > 1 ? domains.slice(1) : undefined,
            validation: acm.CertificateValidation.fromDns(props.zone),
          })
        : undefined;

    // What GitHub Pages sent that a browser acts on, and the two headers it did not.
    const siteHeaders = new cloudfront.ResponseHeadersPolicy(this, 'SiteHeaders', {
      corsBehavior: { accessControlAllowOrigins: ['*'], accessControlAllowMethods: ['GET', 'HEAD'], accessControlAllowHeaders: ['*'], accessControlAllowCredentials: false, originOverride: true },
      securityHeadersBehavior: {
        strictTransportSecurity: { accessControlMaxAge: cdk.Duration.days(365), includeSubdomains: false, override: true },
        contentTypeOptions: { override: true },
        referrerPolicy: { referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN, override: true },
      },
      // Staging serves prod's pages, canonical links and all: kept out of search results.
      customHeadersBehavior: props.stage === 'staging' ? { customHeaders: [{ header: 'X-Robots-Tag', value: 'noindex', override: true }] } : undefined,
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
      comment: `${id}: ${props.stage === 'staging' ? domains![0] : 'marble3.dev'}`,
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

    // A game may only be framed by the site's own pages: a staging game by staging's alone.
    const frameAncestors = domains ? domains.map((d) => `https://${d}`).join(' ') : `https://${siteDistribution.distributionDomainName}`;

    // Staging's name is its own, in this stack: prod's zone stack never changes for it.
    if (props.stage === 'staging' && props.zone) {
      const alias = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(siteDistribution));
      new route53.ARecord(this, 'SiteA', { zone: props.zone, recordName: 'staging', target: alias });
      new route53.AaaaRecord(this, 'SiteAAAA', { zone: props.zone, recordName: 'staging', target: alias });
    }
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
          StringEquals: { 'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com', 'token.actions.githubusercontent.com:sub': GITHUB_MAIN_SUBJECT },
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
