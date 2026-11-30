# Domino-based names for Wasmotion

Ticket #1333 · lookups run 2026-11-30 between 22:55 and 23:11 UTC · read-only: nothing was bought,
registered, published or renamed.

Wasmotion is a small TypeScript 3D game engine (Three.js rendering, Bullet physics in WebAssembly).
This report explores replacement names built on **Domino**, the chain reaction a physics engine
makes visible. Domino GS and Domino 3D were excluded by the brief. Names were judged on: easy to say,
spelled the way it sounds, a searchable single token, a fit with physics/games, and the collisions
found. Nothing here is legal clearance.

## Top three

1. **Dominokick** — `dominokick.com`, npm `dominokick`. The kick is the push that starts the chain
   and the impulse a physics engine applies. Spelled as said, zero hits on the web, npm and GitHub.
   Watch: Kick (kick.com, a large streaming platform) is a different field, but "kick" is common.
2. **Dominotick** — `dominotick.com`, npm `dominotick`. A tick is the engine's simulation step and
   the click of falling tiles. Zero hits on the web, npm and GitHub. Watch: "tick" the insect; the
   InfluxData "TICK stack" in dev tooling.
3. **Dominomotion** — `dominomotion.com`, npm `dominomotion`. Keeps "motion" from Wasmotion, so
   current users and links recognise it, and says what the engine does. Every domain checked is
   unregistered. Watch: five syllables with a "no-mo" stutter; Motion (motion.dev, npm `motion`,
   formerly Framer Motion) is a well-known JavaScript animation library.

Next best: **Dominojolt**, shortest and punchiest, held back only because Jolt Physics is a
leading game physics engine (Godot's default), and Wasmotion runs on Bullet, not Jolt.

## How things were checked

| Check | Source | What a result means |
|---|---|---|
| .com, .net | Verisign RDAP `https://rdap.verisign.com/{com,net}/v1/domain/<d>` | 200 = registered (creation date and registrar read from the record); 404 = not registered |
| .dev, .app | Google Registry RDAP `https://pubapi.registry.google/rdap/domain/<d>` | as above; a 429 (rate limit) was retried slowly until it gave 200 or 404 |
| .games | Identity Digital RDAP `https://rdap.identitydigital.services/rdap/domain/<d>` | as above |
| .io | Registry WHOIS `whois.nic.io` (.io has no entry in the IANA RDAP bootstrap) | "Domain not found." = not registered |
| Registrar price / premium | GoDaddy Domains API `/v1/domains/available` | **refused**: `ACCESS_DENIED — Authenticated user is not allowed access`, so no registrar answered |
| npm package | `https://registry.npmjs.org/<name>` | 200 = taken; 404 = **unlisted**, which is not proof the name can be published |
| npm look-alikes | same endpoint for `domino-<x>`, `domino.<x>`, `domino_<x>`, `<name>-engine`, `<name>js`, `@<name>/core`, plus `/-/v1/search?text=<name>` | npm refuses a new name that equals an existing one once `-`, `.`, `_` are removed |
| npm org scope | `https://registry.npmjs.org/-/org/<name>/package` | 404 = no such org (controls `babel`, `angular` return 200) |
| GitHub handle | `https://api.github.com/users/<name>` | 200 = taken, 404 = free |
| Collisions | Web search, GitHub search, npm search, App Store listings | Exact-phrase lookups; findings below |

Controls returned 200 as expected: `wasmotion.com`, `google.dev`, `play.games`, `google.io`.

**Domain status labels.** *Registered*: the registry has a record. *Available (standard)*: .com/.net
with no record. Verisign has no registry premium tier, so an unregistered .com/.net is sold at
the normal fee (a registrar may still list a reserved name, rarely). *Not registered, premium
unverifiable*: .dev, .app, .games, .io with no record. These registries do price some names as
premium, and only a registrar quote would tell, which was refused. *Unverifiable*: no definite
answer; none remain in this report.

**npm labels.** *Unlisted*: the registry returns 404 for the name and its punctuation variants, and
search shows no near match. Whether `npm publish` would accept it is only known by publishing,
which was out of scope; npm can also refuse names on typosquatting or moderation grounds.
*Blocked (likely)*: unlisted, but a punctuation variant exists, so the similarity rule refuses it.

## Ranked shortlist

All lookups 2026-11-30 (UTC). ".com" means Available (standard). The other TLDs are Not registered,
premium unverifiable, unless the table says otherwise.

| # | Name | .com | Other proposed domains | npm slug | npm result | GitHub |
|---|---|---|---|---|---|---|
| 1 | Dominokick | dominokick.com: available | dominokick.dev, .games, .io, .app; dominokick.net: available | `dominokick` | Unlisted; variants unlisted; org free | free |
| 2 | Dominotick | dominotick.com: available | dominotick.dev, .games, .io, .app; .net: available | `dominotick` | Unlisted; variants unlisted; org free | free |
| 3 | Dominomotion | dominomotion.com: available | dominomotion.dev, .games, .io, .app; .net: available | `dominomotion` | Unlisted; variants unlisted; org free | free |
| 4 | Dominojolt | dominojolt.com: available | dominojolt.dev, .games, .io, .app; .net: available | `dominojolt` | Unlisted; variants unlisted; org free | free |
| 5 | Dominonudge | dominonudge.com: available | dominonudge.dev, .games, .io, .app; .net: available | `dominonudge` | Unlisted; variants unlisted; org free | free |
| 6 | Dominoflip | dominoflip.com: available | dominoflip.dev, .games, .io, .app; .net: available | `dominoflip` | Unlisted; variants unlisted; org free | free |
| 7 | Dominoloop | dominoloop.com: available | dominoloop.dev, .games, .io, .app; .net: available | `dominoloop` | Unlisted; variants unlisted; org free | free |
| 8 | DominoGL | dominogl.com: available | dominogl.dev, .games, .io, .app; .net: available | `dominogl` | Unlisted; variants unlisted; org free | free |
| 9 | Dominotumble | dominotumble.com: available | dominotumble.dev, .games, .io, .app; .net: available | `dominotumble` | Unlisted; variants unlisted; org free | free |
| 10 | Dominopulse | dominopulse.com: available | dominopulse.dev, .games, .io, .app; .net: available | `dominopulse` | Unlisted; variants unlisted; org free | free |
| 11 | Dominospark | dominospark.com: available | dominospark.dev, .games, .io, .app; .net: available | `dominospark` | Unlisted; variants unlisted; org free | free |
| 12 | Dominobolt | dominobolt.com: available | dominobolt.dev, .games, .io, .app; .net: available | `dominobolt` | Unlisted; variants unlisted; org free | free |
| 13 | Dominoplex | dominoplex.com: available | dominoplex.dev, .games, .io, .app; .net: available | `dominoplex` | Unlisted; variants unlisted; org free | free |
| 14 | Dominocascade | dominocascade.com: available | dominocascade.dev, .games, .io, .app; .net: available | `dominocascade` | Unlisted; variants unlisted; org free | free |
| 15 | Dominofall | dominofall.com: available | dominofall.dev, .games, .io, .app; .net: available | `dominofall` | Unlisted; variants unlisted; org free | **taken** |

Exact lookup timestamps (first request per name, UTC, 2026-11-30): dominojolt 23:06:59,
dominomotion 23:07:09, dominofall 23:07:18, dominospark 23:07:28, dominokick 23:07:37,
dominobolt 23:07:46, dominoplex 23:07:55, dominotick 23:08:05, dominoloop 23:08:14,
dominogl 23:08:32, dominocascade 23:08:41, dominotumble 23:08:50, dominoflip 23:08:59,
dominonudge 23:09:08, dominopulse 23:09:17.

### Per name

**1. Dominokick.** Kick = the first push and the impulse. Four syllables, no spelling traps.
Collisions: none for "Domino Kick" (web, npm, GitHub); Kick the streaming platform shares the word.

**2. Dominotick.** Tick = the fixed simulation step, and the sound of toppling tiles. Collisions:
none for "Domino Tick"; generic senses of "tick" (insect, checkmark, InfluxData TICK stack).

**3. Dominomotion.** Continuity with Wasmotion; descriptive. Collisions: none for the phrase;
Motion (motion.dev / npm `motion`) is a major JS animation library in the same audience; Apple Motion.

**4. Dominojolt.** Jolt = sudden impulse; short and memorable. Collisions: none for the phrase;
**Jolt Physics** (Jorrit Rouwe; Godot's default physics engine) is in exactly this domain and would
suggest the engine uses Jolt. Also Jolt Cola, the board game JOLT.

**5. Dominonudge.** The nudge that sets a chain going; playful. The silent "d" in "nudge" is a
small spelling hurdle. Collisions: none found.

**6. Dominoflip.** Simple and friendly, but dominoes topple more than flip. Collisions: none found;
toytheater.com has a domino toy with a "flip" button.

**7. Dominoloop.** Nods to the game loop. Collisions: Loop Dominoes (a dominoes puzzle game),
Domiloops (itch.io game where the last domino retriggers the first).

**8. DominoGL.** Short and technical; reads as a graphics library and may suggest WebGL-only.
Mixed case is needed for readability. Collisions: none found.

**9. Dominotumble.** Evocative but long; "tumble" invites Tumblr associations. Collisions: none found.

**10. Dominopulse.** Generic tech feel. Collisions: none for the phrase; "Pulse" is a crowded product word.

**11. Dominospark.** Search for "Domino Spark" is dominated by Domino Data Lab's "Spark on Domino"
docs (Apache Spark); poor search distinctiveness.

**12. Dominobolt.** Collisions: Festool Domino bolt connectors (woodworking joinery), Bolt.new.

**13. Dominoplex.** Collisions: none for the phrase; "plex" reads as Plex (media server) and is vague.

**14. Dominocascade.** Long. Collisions: **Domino Cascade**, an iPad domino-puzzle game by ORSO Inc.

**15. Dominofall.** Collisions: **DominoFall Lite**, an iOS physics domino puzzle; the `dominofall`
GitHub handle is taken.

## Collisions every Domino name shares

- **HCL Domino** (formerly Lotus Domino), enterprise software; HCL has DOMINO filings in USPTO
  classes 9 and 42 (software), including an application filed January 2026.
- **Domino Data Lab** (domino.ai), an MLOps platform with a registered DOMINO word mark in classes 9
  and 42 and published trademark-usage guidelines.
- **Domino's Pizza**, which dominates "domino" search results.
- **npm `domino`** (fgnass/domino, server-side DOM, about 2.48 M downloads in the week to
  2026-11-29), plus `domino-js`, `dominokit`, `dominode`. A bare "Domino" is not available on npm.
- Domino Printing Sciences, Domino Sugar, Domino Recording Company, and many domino-toppling games.

Because the two software marks are in software classes, any Domino name should get a proper
trademark search before adoption; a compound with a distinctive second word (kick, tick) lowers
confusion with them but doesn't remove it. This report flags obvious confusion only and is not a
clearance opinion.

## Considered and not shortlisted

- **Domino / Domino Engine / DominoJS**: `domino.com`, `dominoengine.com` (registered 2026-09-13, page
  shows only its own name) taken. `dominojs` is unlisted on npm but `domino-js` exists, so the similarity rule would
  likely block it; `dominojs.org` is registered and the `dominojs` GitHub handle is taken.
- **DominoKit, Dominode**: npm packages and .com domains taken.
- **Domino 3D / Domino GS**: excluded by the brief (also existing domino games on Steam/itch.io).
- **Dominoverse**: .com registered 2026-05-12 for an online dominoes game ("Double-six dominoes,
  now online").

## Every name checked (2026-11-30 UTC)

RDAP for domains, npm registry for the package. "Not registered" = RDAP 404.

| Name | .com | .net | .dev | npm (unscoped) |
|---|---|---|---|---|
| domino | Registered 1995-02-28 | Registered 1997-04-04 | Registered 2023-11-01 | Taken — “Server-side DOM implementation based on Mozilla's dom.js” |
| dominojs | Not registered | Not registered | Not registered | Unlisted |
| dominots | Registered 2021-06-25 | Not registered | Not registered | Unlisted |
| dominoengine | Registered 2026-09-13 | Not registered | Not registered | Unlisted |
| dominokit | Registered 2018-03-20 | Not registered | Not registered | Taken — “Command line tool to generate domino projects and modules” |
| dominoworks | Registered 2000-01-10 | Registered 2026-03-26 | Not registered | Unlisted |
| dominoforge | Registered 2026-03-10 | Not registered | Registered 2026-04-05 | Unlisted |
| dominolab | Registered 2012-03-02 | Not registered | Not registered | Unlisted |
| dominolabs | Registered 2009-03-09 | Registered 2026-09-07 | Not registered | Unlisted |
| dominoplay | Registered 2012-01-29 | Registered 2026-01-24 | Not registered | Unlisted |
| dominofall | Not registered | Not registered | Not registered | Unlisted |
| dominorun | Registered 2008-06-15 | Not registered | Not registered | Unlisted |
| dominoverse | Registered 2026-05-12 | Not registered | Not registered | Unlisted |
| dominoworld | Registered 2004-01-25 | Registered 2026-05-29 | Not registered | Unlisted |
| dominomotion | Not registered | Not registered | Not registered | Unlisted |
| dominophysics | Not registered | Not registered | Not registered | Unlisted |
| dominoplex | Not registered | Not registered | Not registered | Unlisted |
| dominostack | Registered 2000-03-20 | Not registered | Not registered | Unlisted |
| dominotopple | Registered 2026-01-21 | Not registered | Not registered | Unlisted |
| dominotick | Not registered | Not registered | Not registered | Unlisted |
| dominoloop | Not registered | Not registered | Not registered | Unlisted |
| dominocraft | Registered 2015-07-01 | Not registered | Not registered | Unlisted |
| dominobox | Registered 2024-06-06 | Not registered | Not registered | Unlisted |
| dominospark | Not registered | Not registered | Not registered | Unlisted |
| dominodrop | Registered 2015-01-30 | Not registered | Not registered | Unlisted |
| dominochain | Registered 2021-05-22 | Not registered | Not registered | Unlisted |
| dominobit | Not registered | Not registered | Not registered | Unlisted |
| dominovox | Registered 2013-09-16 | Not registered | Not registered | Unlisted |
| dominocube | Registered 2022-03-02 | Not registered | Not registered | Unlisted |
| dominofx | Registered 2009-07-17 | Registered 2009-07-17 | Not registered | Unlisted |
| dominowasm | Not registered | Not registered | Not registered | Unlisted |
| dominorig | Not registered | Not registered | Not registered | Unlisted |
| dominobolt | Not registered | Not registered | Not registered | Unlisted |
| dominosmith | Not registered | Not registered | Not registered | Unlisted |
| dominopulse | Not registered | Not registered | Not registered | Unlisted |
| dominoblocks | Not registered | Not registered | Not registered | Unlisted |
| dominoyard | Not registered | Not registered | Not registered | Unlisted |
| dominoarena | Registered 2018-04-19 | Registered 2026-01-20 | Not registered | Unlisted |
| dominoid | Registered 2018-03-15 | Registered 2000-06-13 | Not registered | Unlisted |
| dominova | Registered 2005-12-23 | Registered 2000-02-14 | Not registered | Unlisted |
| dominode | Registered 2013-03-29 | Not registered | Not registered | Taken — “DOM in Node.js” |
| dominogl | Not registered | Not registered | Not registered | Unlisted |
| dominoxr | Not registered | Not registered | Not registered | Unlisted |
| dominotiles | Registered 2006-04-01 | Not registered | Not registered | Unlisted |
| dominorush | Registered 2026-06-06 | Not registered | Not registered | Unlisted |
| dominomachine | Registered 1998-04-17 | Not registered | Not registered | Unlisted |
| dominogames | Registered 1998-11-28 | Registered 2025-06-09 | Not registered | Unlisted |
| dominostudio | Registered 2006-01-11 | Registered 2006-04-18 | Not registered | Unlisted |
| dominotumble | Not registered | Not registered | Not registered | Unlisted |
| dominokinetic | Not registered | Not registered | Not registered | Unlisted |
| dominojolt | Not registered | Not registered | Not registered | Unlisted |
| dominonudge | Not registered | Not registered | Not registered | Unlisted |
| dominokick | Not registered | Not registered | Not registered | Unlisted |
| dominocascade | Not registered | Not registered | Not registered | Unlisted |
| dominobounce | Not registered | Not registered | Not registered | Unlisted |
| dominospin | Registered 2026-03-13 | Not registered | Not registered | Unlisted |
| dominoroll | Not registered | Not registered | Not registered | Unlisted |
| dominoglide | Not registered | Not registered | Not registered | Unlisted |
| dominotap | Not registered | Not registered | Not registered | Unlisted |
| dominoflip | Not registered | Not registered | Not registered | Unlisted |
| dominoline | Not registered | Not registered | Not registered | Unlisted |
| dominorally | Registered 2004-11-12 | Not registered | Not registered | Unlisted |
| dominozap | Not registered | Not registered | Not registered | Unlisted |
| dominobang | Not registered | Not registered | Not registered | Unlisted |
| dominopush | Not registered | Not registered | Not registered | Unlisted |
| dominoquake | Not registered | Not registered | Not registered | Unlisted |
| dominoclick | Not registered | Not registered | Not registered | Unlisted |
| dominohq | Registered 2025-10-04 | Not registered | Not registered | Unlisted |
| getdomino | Registered 2012-08-26 | Not registered | Not registered | Unlisted |
| playdomino | Registered 2019-10-26 | Registered 2026-09-02 | Not registered | Unlisted |
| godomino | Registered 2002-11-23 | Not registered | Not registered | Unlisted |
