# Hosting marble3.dev on AWS

The docs site on S3 and CloudFront in the `marble3` account (profile `marble3`, us-east-1), with
room for published games at `/games`. GitHub Pages serves marble3.dev until the cutover below.

| Path | What |
| --- | --- |
| `aws/` | CDK: `marble3-prod-dns` (the marble3.dev zone), `marble3-prod-website`, `marble3-preview-website` |
| `functions/` | the CloudFront Functions: `site-request.js` (clean URLs, directory slashes, www → apex), `games-request.js`, `play-request.js` |
| `games.mjs`, `CONTRACT.md` | what a publisher writes for `/games` and `/games/<slug>` |
| `publish.mjs` | a reference publisher, run by hand |
| `check-build.mjs` | refuses a docs build the distribution would serve differently from GitHub Pages (CI runs it) |
| `check.mjs` | route, asset, HTTPS and isolation checks against a deployed stage |
| `fixture/` | the crate field as a standalone game, for the checks |
| `deploy` | everything above, by stage |

## What serves what

```
marble3.dev ── SiteDistribution ─┬─ /*, site-request.js ───────────► Site bucket (the VitePress build)
                                 └─ /games, /games/*, games-request ► Games bucket games/ (catalogue, game pages)
<id>.cloudfront.net ─ PlayDistribution, play-request.js ───────────► Games bucket builds/ (games' code)
                                                                      Games bucket registry/ (never served)
```

- Each distribution reads only its own prefix (the bucket policies say so); no bucket is public.
- The play origin is another site: `cloudfront.net` is on the Public Suffix List, so a game shares
  no cookie or storage with marble3.dev, and the editor at engine.marble3.dev never shares an
  origin with code a creator wrote. Its CSP lets only marble3.dev frame it.
- Hashed files under `/assets/` are cached for a year and never deleted by a release; pages and
  everything else for five minutes. A release invalidates `/*`.
- 403 and 404 from S3 become the site's `404.html` with status 404, as on GitHub Pages.

## Deploying

```sh
hosting/deploy diff preview                 # what infra would change; it changes nothing
hosting/deploy infra preview                # buckets, distributions, an empty /games
cd website && npm run build && cd ..
hosting/deploy release preview              # check-build, upload, invalidate
hosting/deploy check preview                # every check, against the preview's cloudfront.net names
website/node_modules/.bin/vite build --config hosting/fixture/vite.config.mjs
node hosting/publish.mjs preview publish crate-field hosting/fixture/dist --title "Crate field"
hosting/deploy check preview --game crate-field
```

`hosting/deploy destroy preview` empties the preview's buckets and deletes its stack. Prod's
buckets are retained if its stack is deleted. Cloud identifiers stay out of the repository: the
scripts read them from the stacks.

## Cutover

Each step is the owner's to start, and each can be undone on its own. Before any of them:
`hosting/deploy status` and a fresh copy of GoDaddy's records (`GET /v1/domains/marble3.dev/records`).

DNS today (GoDaddy, read 2026-12-30): `@` the four GitHub Pages A and AAAA records, `www` CNAME
`bhirbec.github.io`, `room` A (the room's Elastic IP), TXT `@` google-site-verification, TXT
`_dmarc`, TXT `_github-pages-challenge-bhirbec`, CNAME `_domainconnect`; no MX, no DNSSEC.
GoDaddy cannot point an apex at CloudFront (no ALIAS), which is why the zone moves to Route 53
first. The registrar stays GoDaddy.

1. **Route 53 zone, answering what GoDaddy answers.** `hosting/deploy diff dns pages`, then
   `hosting/deploy dns pages`. `hosting/deploy zone-check` must print `same` for every record.
   Nothing public changes. *Undo:* delete the `marble3-prod-dns` stack.
2. **Name servers to Route 53.** On GoDaddy: Domain → DNS → Nameservers → "I'll use my own", the
   four printed by step 1. Never through the records API, which rewrote the name servers once
   (`PUT /records/NS/...`); `PATCH /v1/domains/marble3.dev {"nameServers": [...]}` is the
   domain-level call that does this on purpose. The .dev registry holds NS for 3 hours, so wait
   that long before step 3; check with `dig +norec NS marble3.dev @ns-tld1.charlestonroadregistry.com`.
   Visitors see the same answers throughout. *Undo:* put back `ns23.domaincontrol.com` and
   `ns24.domaincontrol.com`; GoDaddy's zone is left as it was, so it answers again at once.
3. **The prod site, before it has the name.** `hosting/deploy diff website`, then
   `hosting/deploy infra website`: the ACM certificate for marble3.dev and www validates in the
   Route 53 zone (minutes), the distribution takes both names. Then `hosting/deploy release prod`
   and `hosting/deploy check prod --resolve`, which asks CloudFront for `https://marble3.dev`
   itself, certificate included, while DNS still points at GitHub. *Undo:* nothing is visible yet.
4. **The site moves.** `hosting/deploy diff dns cloudfront`, then `hosting/deploy dns cloudfront`:
   apex A/AAAA become aliases of the distribution, `www` a CNAME to it (TTL 5 minutes). Then
   `hosting/deploy check prod`. Set the repository variable `AWS_WEBSITE_DEPLOY_ROLE` to the
   stack's `GitHubDeployRoleArn` so every push to main releases here as well as to Pages.
   *Undo:* `hosting/deploy dns pages`; GitHub Pages has kept deploying and still has the custom
   domain, so it answers again within five minutes.
5. **Later, once the owner is satisfied** (weeks, not before): turn off GitHub Pages and remove
   `pages.yml`, and delete the GoDaddy-hosted records. From then on, rolling back means turning
   Pages back on. Leaving Pages pointed at a domain it no longer receives lets its certificate
   lapse, so do not leave it in between for months.

`room.marble3.dev` is an A record in both zones with the same address (read from marble-pro's
`marble3-prod-room` stack); no step touches the room. Analytics: main has none today (GA4 is on
the unmerged `ga4-analytics` branch, keyed to the host `marble3.dev`), and the move changes
neither the host nor the pages.

## Cost

At today's traffic, about **$0.50 a month**: the Route 53 hosted zone. CloudFront's always-free
tier (1 TB out, 10 million requests and 2 million function invocations a month) covers the site
and the games many times over; past it, about $0.085 a GB and $0.01 per 10,000 requests in North
America and Europe. S3 holds about 25 MB per stage (cents). The ACM certificate, OAC, the
functions' first 2 million calls, the first 1,000 invalidation paths a month and IAM cost nothing.
The preview costs the same few cents while it exists. An optional registrable domain for the play
origin (CONTRACT.md) would add its registration, $10–40 a year.
