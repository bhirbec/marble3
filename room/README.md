# The room

One shared world at **https://room.marble3.dev**: everyone who opens the page gets a ball in the
same arena, simulated by Bullet on a server. A prototype for two people, not a platform: one room,
no accounts, nothing stored.

| Path | What |
| --- | --- |
| `server/` | Go: the HTTP and WebSocket server, the room's loop, and `physics/`, the cgo bridge to native Bullet |
| `web/` | the page: a Vite app on the `marble3` engine of this checkout |
| `aws/` | CDK: the instance, its address and the hosted zone |
| `host/` | what a release installs on the instance: the systemd unit and `install.sh` |
| `checks/` | `play.mjs` plays the room from separate browsers; `bots.mjs` measures it without one |
| `deploy` | build, release, roll back, status |

## How it works

**One loop owns Bullet.** `server/room/room.go` steps the world 60 times a second and is the only
code that calls the bridge. A connection never touches the world: its inputs go to a mailbox that
keeps the latest direction held (a direction is a state, so a flood only overwrites itself), and
joining, leaving and reset go through one bounded queue. With nobody connected the loop does not
tick at all.

**The bridge is a narrow C ABI** (`server/physics/bridge.h`): create a world, add and remove
bodies by integer handle, push a body, step once, read every body's pose and velocities in one
call. Bullet is compiled by cgo together with the bridge, from its own three unity files, so
`go build` is the whole native build. A separate physics process talking over a pipe was not
warranted: one loop already serialises every call, and at 35 µs a step there is nothing to isolate.

**Snapshots are paced apart from physics**: 20 a second by default (`-snap`), each with a sequence
number, the physics tick it describes and the last input the server applied for that player. A
snapshot carries only the bodies whose state changed since the last one; once a second it carries
all of them, so a missed one is never wrong for long. The protocol is JSON text, documented at the
top of `server/room/protocol.go`. The world itself (floor, walls, shapes, colours, the rules a
ball is driven by) is served once, at `/world.json`.

**The page draws the server's state, a little in the past.** The engine change is one option:
a `PhysicEntity` given a `pose` source takes its mesh's pose from it and keeps its body out of the
local world (`src/entity/physic.ts`). `web/src/remote.ts` is that source: it buffers snapshots and
draws the room 100 ms back (two snapshot intervals), between the two states around that moment.
There is no prediction: the player's own ball is drawn from the server like every other.
`?local` builds the same world without a `pose`, on the page's own Bullet, alone; `?debug` shows
rates, ping and the time from a key press to the ball moving.

**One public room.** The server gives each connection a ball and an id that is never reused; an
input message names no body, so it can only move the ball of the connection it arrived on.
Reconnecting is joining again, as a new player. The world is not stored: it goes back to its
starting layout when the last player leaves, when anyone presses Reset, and when the service
restarts.

| Limit | Value | Where |
| --- | --- | --- |
| Players | 8 | `-players` |
| Connections per address | 4 (a household shares one) | `-per-ip` |
| Moving bodies | 14 shared + one per player | `room/world.go` |
| Frame from a client | 512 bytes | `room/conn.go` |
| Messages from a client | 90 a second; the rest are dropped, 2,000 dropped ends the connection | 〃 |
| Malformed frames | 8, then the connection ends | 〃 |
| Waiting for a slow client | 64 lifecycle messages (overflow ends the connection) and one snapshot (a newer one replaces it) | 〃 |
| Write / read timeout | 5 s / 30 s | 〃 |
| Without moving | 15 minutes, then disconnected; a key or a tap rejoins | `-idle` |

### Native and browser Bullet

Both are Bullet 3.25 at commit `2c204c49`, the one `bullet-ts` 0.2.1 was built from
(`server/fetch-bullet.sh` pins it by checksum), single precision, and the bridge sets bodies up as
the engine does: gravity −10, friction 0.8, damping 0.05 / 0.2, margin 0.05, no implicit
gyroscopic term on balls. They differ in:

| | Server | Browser |
| --- | --- | --- |
| Build | clang (zig 0.14) for `aarch64-linux-musl`, `-O2` | Emscripten 7.0.1 to WebAssembly, `-O3 -flto` |
| Stepping | exactly one 1/60 s step per tick | the frame's time, in up to two 1/60 s substeps |
| Shapes | boxes and balls | everything the engine offers |

Nothing relies on the two computing the same result: in the room only the server simulates.

## Run it

```sh
npm ci                                   # at the repository root: builds the engine the page imports
cd room/server && ./fetch-bullet.sh      # once: Bullet's source into third_party/ (140 MB download, 9 MB kept)
go test -race ./...                      # GOWORK=off if a go.work sits above the checkout
go run . -any-origin                     # the room on 127.0.0.1:8787

cd room/web && npm ci && npm run dev     # the page on :5199, proxied to that server
node room/checks/play.mjs                # from the root: three browsers against 127.0.0.1:8787 (needs web/dist: npm run build)
```

The page's own tests run with the repository's: `npm test` at the root (`--project room`).

## Deploy

Needs the `marble3` AWS profile, Go, Node and zig (`brew install zig`). zig is the C++ cross
compiler: it turns the server and Bullet into one static Linux arm64 binary on a Mac, without Docker.

```sh
room/deploy infra            # CDK: both stacks; prints the zone's name servers
room/deploy release          # build this checkout, upload, install on the host, check /healthz
room/deploy rollback [id]    # the release before the current one, or the one named
room/deploy status           # what runs, what is installed, memory, /stats
room/deploy logs [lines]
```

A release is `<UTC time>-<commit>`: the binary, the built page, the unit and `install.sh`, as one
archive in the releases bucket. The host fetches it through Systems Manager (there is no SSH),
unpacks it under `/opt/marble3-room/releases/`, points `/opt/marble3-room/current` at it and
restarts the service. If the room does not answer as the new release within ten seconds,
`install.sh` puts the previous one back. The host keeps its five newest releases; `rollback`
switches between them without a download, in about three seconds. systemd restarts the service if
it dies (two seconds, measured with `kill -9`) and starts it at boot (the room answered 20 s after
a reboot request, with the certificate it had).

TLS is in the binary (`golang.org/x/crypto/acme/autocert`): the first request for
`room.marble3.dev` obtains a Let's Encrypt certificate, kept in `/var/lib/marble3-room/certs` and
renewed by the server. Running it accepts Let's Encrypt's subscriber agreement.

### What exists

AWS account `marble3`, region us-west-2: 38 ms from the owner's network, against 53 for us-east-2
and 61 for us-east-1, at the same prices.

| Stack | What |
| --- | --- |
| `marble3-prod-room` | one t4g.nano (Amazon Linux 2023 arm64, 8 GB gp3, standard CPU credits) with an Elastic IP, a VPC with one public subnet and no NAT gateway, the releases bucket |
| `marble3-prod-room-dns` | the hosted zone `room.marble3.dev`, with an A record to that address |
| `CDKToolkit` | CDK's own bootstrap stack |

The stacks' outputs and `room/deploy status` give the ids. Inbound, the instance accepts ports 443
and 80 only. Its role can use Systems Manager and read the releases bucket, nothing else.
Deploying takes the `marble3` profile, an administrator of that account.

### DNS

marble3.dev stays on GitHub Pages and on GoDaddy's name servers; nothing there moved. **Today
`room.marble3.dev` resolves through one A record in GoDaddy's zone**, not through the Route 53
zone: GoDaddy's API cannot hold NS records for a subdomain (it applies any NS record as a change
of the whole domain's name servers), so the delegation has to be made on GoDaddy's DNS page,
signed in. To move the name to Route 53, there: delete the `room` A record, then add four NS
records named `room`:

```
ns-156.awsdns-19.com   ns-1863.awsdns-40.co.uk   ns-563.awsdns-06.net   ns-1189.awsdns-20.org
```

Both answer with the same address, so the switch changes nothing for a player. To stay on the A
record instead, `cdk destroy marble3-prod-room-dns` after removing the record from the room stack
saves the zone's $0.50 a month.

### Cost

On-demand list prices, us-west-2, 730 hours:

| | A month |
| --- | --- |
| t4g.nano, $0.0042 an hour | $3.07 |
| Public IPv4 address, $0.005 an hour | $3.65 |
| 8 GB gp3 | $0.64 |
| Route 53 hosted zone | $0.50 |
| Releases in S3, logs (the host's own journal) , TLS | under $0.01 |
| Traffic: about 35 MB an hour per player; the first 100 GB a month are free | $0.00 |
| **Total** | **about $7.90** |

Standard CPU credits mean a busy room slows down rather than billing more. A t4g.micro (1 GiB) is
one line in `aws/room-stack.ts` and $3.07 more a month.

## Measured

2026-12-23, on the t4g.nano (2 Graviton2 vCPUs, 0.5 GiB), clients in Colorado. `checks/play.mjs`
passed its 16 checks against the public URL, from three headless Chromium browsers, on releases
`20261223T235558Z-dbd6755` and `20261224T001130Z-1957f24`; `checks/bots.mjs` gave the table.

| | 2 players | 4 players |
| --- | --- | --- |
| Physics steps a second (target 60) | 60.01 | 59.97 |
| Snapshots a second (target 20) | 20.00 | 19.99 |
| Time in a step, average / worst | 76 µs / 100 µs | 98 µs / 136 µs |
| Bodies in the world | 23 | 25 |
| Down, per player, everyone rolling | 9.9 kB/s | 13.3 kB/s |
| Gap between snapshots, median / 95th | 50 ms / 53 ms | 50 ms / 54 ms |
| Ping round trip, median / 95th | 38 ms / 64 ms | 41 ms / 64 ms |
| Server process CPU | 3.1% of one vCPU | 3.1% |
| Server process memory | 20.5 MB | 20.6 MB |

At rest a player receives 1.5 kB/s. A player sends 0.2 kB/s holding a key, and up to 1.4 kB/s
while also turning the view (30 inputs a second). The host uses 136 MB of its 412 MB. Nothing was
dropped, rate-limited or respawned in any run.

**Key press to the ball moving on screen**: 163 ms and 192 ms median in two runs (141 to 221 over
16 presses) in a headless browser at 24 frames a second against the public room. With no network
(same machine, 60 frames a second) it is 117 ms: the 100 ms the room is drawn back, plus a tick
and a frame.

**Connections and physics are separate budgets.** Connections are capped by configuration, 8
players, and each costs bandwidth, not physics. Physics is capped by the step: on this instance,
one core, a step of 20 moving bodies takes 35 µs, of 100 takes 194 µs, of 500 takes 1.4 ms, against
16.7 ms available. The instance's sustained budget (5% of each vCPU) is the tighter limit: about
300 moving bodies at 60 Hz.

**Snapshot rate.** Same two bots, same steering, room on the local machine:

| Snapshots a second | Down per player | Key press to motion, no network |
| --- | --- | --- |
| 1 | 0.9 kB/s | over 2 s: the ball moves after the key is released |
| 10 | 3.0 kB/s | 200 ms |
| **20** | 8.2 kB/s | 117 ms |
| 30 | 13.5 kB/s | 85 ms |
| 60 | 29.9 kB/s | 52 ms |

Without prediction the room is drawn two intervals back, so the rate sets the delay far more than
the bandwidth, which is small at any of these. One snapshot a second cannot be steered; ten adds
85 ms for 5 kB/s saved. Twenty is the default; thirty is the next thing to try if steering feels
soft, before writing prediction.

## Not done

- Prediction and reconciliation of the player's own ball: the `ack` in each snapshot is there for it.
- The camera passes through crates, and nothing shows which ball is whose but its colour.
- The world is a Go function (`room/world.go`); a second room or a world loaded from data is the
  framework this prototype is not.
