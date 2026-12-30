# Publishing games to marble3.dev

What the creator app (engine.marble3.dev, a later ticket) must do to put a single-player game at
`https://marble3.dev/games/<slug>`. `games.mjs` holds the names, keys and page templates below as
code; `publish.mjs` is a reference implementation of the steps. The docs are never rebuilt for a
game.

Staging is the same contract at `https://staging.marble3.dev` (stack `marble3-staging-website`):
its own buckets, play origin and `PublisherPolicyArn`, and a play origin that only staging's pages
may frame. A publisher for staging is configured with staging's outputs, never prod's; nothing
below differs but the origin.

## URLs

| URL | What | Object |
| --- | --- | --- |
| `https://marble3.dev/games` | the catalogue: every published game, no login | `games/index.html` (and `games/index.json`) |
| `https://marble3.dev/games/<slug>` | one game's page, no login | `games/<slug>/index.html` |
| `https://<play origin>/<slug>/<build>/` | the game itself, framed by its page | `builds/<slug>/<build>/…` |

`/games/` and `/games/<slug>/` redirect to the URLs without the slash. A slug is lowercase letters,
digits and single hyphens, at most 48 characters, and none of `RESERVED` in `games.mjs` (`index`,
`new`, `api`, `catalogue`, …). The docs build may not have a `games` path (`check-build.mjs`).

## One slug, one game

`registry/<slug>.json` is the record of a slug. It is never served and never deleted.

1. **Claim**: `PutObject registry/<slug>.json` with `If-None-Match: *`, state `claimed`. S3 refuses
   the write with 412 if the slug exists, so two publishers can never hold one slug. Claim before
   uploading anything.
2. **Upload** the game to `builds/<slug>/<build>/`, `Cache-Control: public, max-age=31536000, immutable`.
   `<build>` is new for every upload (`BUILD_ID`); a build is never overwritten.
3. **Publish**: rewrite the record with `If-Match: <its ETag>`, state `published`, with `title`,
   `description`, `build`, `publishedAt`, `updatedAt`. Then write `games/<slug>/index.html`
   (`renderGamePage`) and the catalogue (`renderCatalogue`, `catalogueJson`), all with
   `Cache-Control: public, max-age=60`, and invalidate `/games*` on the site distribution
   (CloudFront keys `/games/<slug>` as `/games/<slug>/index.html`, so the bare path would miss).
4. **Update**: steps 2 and 3 with a new build; keep the previous build for pages already open, delete
   older ones.
5. **Unpublish**: state `unpublished` (the slug stays taken), delete the page and every build,
   rewrite the catalogue, invalidate `/games*` on the site and `/<slug>/*` on the play distribution.

Only records in state `published` reach the catalogue or a page; a claimed or unpublished game is
nowhere a visitor can read. The catalogue is rewritten from the whole registry by one publisher at
a time; past a few hundred games, keep a list instead of reading every record.

## Who may write what

| Who | May |
| --- | --- |
| `hosting/deploy release` (owner, or GitHub Actions on main through `GitHubDeployRole`) | the Site bucket and its invalidations. Nothing under the Games bucket. |
| the creator app's server, with the `PublisherPolicyArn` managed policy attached to its role | `games/*`, `builds/*`, `registry/*` of the Games bucket; invalidations of both distributions. Nothing of the Site bucket. |
| a game | nothing: it is static files on the play origin. |

Generated code never runs where a credential is. The publisher uploads a game's files as data and
never executes them. The game runs in the visitor's browser, on the play origin, inside
`<iframe sandbox="allow-scripts allow-same-origin allow-pointer-lock" allow="fullscreen; gamepad; autoplay">`.
The play origin is a cloudfront.net name, a site of its own (Public Suffix List), so a game cannot
read marble3.dev's or engine.marble3.dev's cookies or storage, and requests it makes do not carry
them. `allow-same-origin` only gives the game its own origin's storage, for saves. The page around
it has no script (`script-src 'none'`) and frames only the play origin. The play origin's
`frame-ancestors` lets only marble3.dev frame a game.

Do not move the play origin to a subdomain of marble3.dev: it would be same-site with the editor,
and cookies set for `marble3.dev` (as Clerk does for its session, when accounts come) would reach
it. A branded play origin must be a registrable domain of its own (for example `marble3.games`),
added to `PlayDistribution` as an alternate name with its own certificate.

## Caching

| Objects | Cache-Control | After a change |
| --- | --- | --- |
| `builds/**` | `public, max-age=31536000, immutable` | never changed; a new build is a new path |
| `games/**` | `public, max-age=60` | invalidate `/games*` |
| `registry/**` | not served | — |
