# Hosting marble3.dev on AWS

The docs site on S3 and CloudFront in the `marble3` account (profile `marble3`, us-east-1), with
room for published games at `/games`. GitHub Pages serves marble3.dev until the cutover below.

| Path | What |
| --- | --- |
| `aws/` | CDK: `marble3-prod-dns` (the marble3.dev zone), `marble3-prod-website`, `marble3-staging-website`, `marble3-preview-website`; `aws/test/` their tests (`npm test` there) |
| `functions/` | the CloudFront Functions: `site-request.js` (clean URLs, directory slashes, www → apex), `games-request.js`, `play-request.js` |
| `games.mjs`, `CONTRACT.md` | what a publisher writes for `/games` and `/games/<slug>` |
| `publish.mjs`, `stages.mjs` | a reference publisher, run by hand; each stage's stack and site origin |
| `migrate-www.mjs` | the one-off move of www from a CNAME to A/AAAA records (cutover step 3) |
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

## Stages

| Stage | Stack | Site | Data |
| --- | --- | --- | --- |
| prod | `marble3-prod-website` | `https://marble3.dev` (www → apex) | its own buckets, kept if the stack goes |
| staging | `marble3-staging-website` | `https://staging.marble3.dev` | its own buckets, certificate, play origin, `PublisherPolicyArn` |
| preview | `marble3-preview-website` | its `cloudfront.net` name | its own buckets |

Staging is prod's shape under another name: the same functions, `/games` contract and checks,
with nothing shared. Its certificate (staging.marble3.dev alone) validates in the zone, and its
A/AAAA alias records are in its own stack, so creating or destroying it never changes
`marble3-prod-dns`. Its play origin lets only `https://staging.marble3.dev` frame a game, and its
pages carry `X-Robots-Tag: noindex` (they are prod's pages, canonical links included). There is no
GitHub deploy role for it: it is released by hand, and the creator app's staging server publishes
there with staging's own `PublisherPolicyArn` (CONTRACT.md). It does not touch the engine's
`staging.engine.marble3.dev` and `staging.api.engine.marble3.dev`, which are records in the zone
outside these stacks.

```sh
hosting/deploy diff staging                 # a pure create the first time
hosting/deploy infra staging                # certificate (minutes), distributions, its records, an empty /games
cd website && npm run build && cd ..
hosting/deploy release staging
hosting/deploy check staging                # against https://staging.marble3.dev itself
website/node_modules/.bin/vite build --config hosting/fixture/vite.config.mjs
node hosting/publish.mjs staging publish crate-field hosting/fixture/dist --title "Crate field"
hosting/deploy check staging --game crate-field
```

`hosting/deploy destroy staging` empties its buckets and deletes its stack, records and certificate.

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

DNS before the cutover (GoDaddy, read 2026-12-30): `@` the four GitHub Pages A and AAAA records,
`www` CNAME `bhirbec.github.io`, `room` A (the room's Elastic IP), TXT `@` google-site-verification,
TXT `_dmarc`, TXT `_github-pages-challenge-bhirbec`, CNAME `_domainconnect`; no MX, no DNSSEC.
GoDaddy cannot point an apex at CloudFront (no ALIAS), which is why the zone moves to Route 53
first. The registrar stays GoDaddy. Steps 1 and 2 were done on 2026-12-30: from then on a new
marble3.dev record belongs in the Route 53 zone (in a stack, or beside them), never at GoDaddy.

**www and CAA.** ACM checks CAA before it issues or renews, and the lookup follows a CNAME: while
www was a CNAME of `bhirbec.github.io`, it found github.io's CAA (Let's Encrypt, DigiCert, Sectigo)
and the certificate failed with `CAA_ERROR` (step 3 on 2026-12-30). So www is now A and AAAA
records, never a CNAME: on Pages, the four addresses each of bhirbec.github.io (what the CNAME
resolved to, so Pages sees the same requests and still redirects www to the apex); on CloudFront,
aliases of the distribution. The lookup then ends at marble3.dev, which has no CAA. No CAA record
is added or relaxed anywhere. Certifying the apex alone first was the other way: it would have kept
www on Pages after the move, with a second certificate and the same CAA failure for www later.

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
3. **The prod site, before it has the name.**
   1. *www to A/AAAA.* `hosting/deploy migrate-www --plan` prints the next step;
      `hosting/deploy migrate-www` does them all, each chosen from what the stack and the zone hold
      now, so a run that stopped is finished by running it again. It first checks that the apex is
      still on Pages and that bhirbec.github.io resolves to exactly the four and four addresses.
      CloudFormation can neither change a record's type in place nor import a record set, and
      Route 53 allows nothing beside a CNAME; so the stack's www records are *weighted* (one set,
      `www`, weight 1, which resolvers get exactly as a simple record), and the migration holds www
      with a weighted set of its own, `migrate-www`, while the stack's is created beside it:
      `retain` (deploy: the stack's CNAME gets DeletionPolicy Retain, no record changes), `swap`
      (one Route 53 change batch, atomic: DELETE the CNAME as listed, CREATE the `migrate-www` A and
      AAAA with Pages' addresses; a record anyone else changed fails the whole batch), `detach`
      (deploy: the stack lets go of the CNAME it no longer has; retained, so CloudFormation calls
      no Route 53; only after reading Retain back from the deployed template), `adopt` (deploy: the
      stack creates its `www` A and AAAA, the same addresses, beside them), `cleanup` (one atomic
      batch: DELETE the `migrate-www` sets as listed). www answers throughout, with the same
      addresses. Then `hosting/deploy diff dns pages` shows no change, and
      `hosting/deploy zone-check` prints `same` for www once resolvers' 5 minutes are past. `hosting/deploy dns` and `infra website` ask `migrate-www.mjs --state`
      first and refuse unless it says `done` (`dns` also when there is no zone stack yet); a state
      it does not know, or any AWS error, is a refusal. Before each step that changes anything it
      checks again that the apex A and AAAA are still Pages', that bhirbec.github.io resolves to exactly
      them, and that the zone's `room` record is the address marble-pro's stack gives (so a deploy
      here changes www alone); `--plan` runs these checks too. `--plan` and `--state` change
      nothing, and any other option is refused.
      **Open question, settled by the swap itself:** Route 53's API reference says a weighted set
      holds one value, its developer guide that it may hold several; these sets hold four. The swap
      is the first step that depends on it and is atomic: if Route 53 refuses it, nothing has
      changed but the CNAME's Retain (harmless; `hosting/deploy dns pages` from main removes it),
      and the weighted design must then become one set per address before going on.
      *Undo:* before `swap`, nothing visible has changed (`hosting/deploy dns pages` from main
      takes the Retain off again). From `swap` until `adopt`, `hosting/deploy migrate-www --unswap`
      puts the CNAME back in the zone, atomically, and only if the `migrate-www` sets still hold
      exactly Pages' addresses. Before `detach` that is a full undo: the stack still names the
      CNAME. After `detach` it undoes what resolvers see, not the stack: the CNAME is then outside
      it, so main's template cannot be deployed again (it would create the CNAME that exists), and
      the way on is `hosting/deploy migrate-www` again (it swaps from there). If `adopt` fails,
      CloudFormation rolls back to `detach`'s state and the `migrate-www` sets keep answering: stop
      there, and either `--unswap` or fix and rerun. After `adopt`, nothing to undo: the records
      answer what the CNAME did.
   2. `hosting/deploy diff website`, then `hosting/deploy infra website` (a stack left in
      ROLLBACK_COMPLETE by the first attempt is replaced): the ACM certificate for marble3.dev and
      www validates in the Route 53 zone (minutes; its validation records are already there), the
      distribution takes both names. Then `hosting/deploy release prod` and
      `hosting/deploy check prod --resolve`, which asks CloudFront for `https://marble3.dev`
      itself, certificate included, while DNS still points at GitHub. *Undo:* nothing is visible yet.
4. **The site moves.** `hosting/deploy diff dns cloudfront`, then `hosting/deploy dns cloudfront`:
   apex and www A/AAAA become aliases of the distribution, in place (the 5-minute TTL of the Pages
   records is what resolvers may still hold; an alias has its target's). Then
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
The preview and staging cost the same few cents each while they exist. An optional registrable domain for the play
origin (CONTRACT.md) would add its registration, $10–40 a year.
