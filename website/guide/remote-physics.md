---
description: "Remote physics in Marble3: give an FPS a room's address and a server simulates the world while the page draws it. What RemotePhysics does, what it does not, and the protocol a room speaks."
---

# Remote physics

An `FPS` simulates its world on the page unless it is told where else the world is simulated:

```ts
const fps = new FPS();                                        // Bullet on this page
const fps = new FPS({ physics: 'https://room.example.com' }); // a room simulates it; this page draws it
```

The second form builds a `RemotePhysics`. A **room** is a server that runs the world for everyone
connected to it: it steps the physics, applies the game's rules and tells each page where
everything is. The page keeps its renderer, its entities, its input and its loop; it stops having a
physics world of its own.

Marble3 ships the page's side and the [protocol](#the-protocol). It ships no server: any server
that speaks the protocol is a room.

## The same game, both ways

```ts
import * as THREE from 'three';
import { FPS } from 'marble3';
import { Player } from 'marble3/player';
import { Box } from 'marble3/object';

const room = new URLSearchParams(location.search).get('room') ?? undefined;
const fps = new FPS({ physics: room });   // undefined: local

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 4000);
fps.add(new Box({ mass: 0, width: 40, height: 1, depth: 40, position: { x: 0, y: -0.5, z: 0 } }));
fps.add(new Box({ id: 'crate', position: { x: 0, y: 4, z: -3 } }));
const player = new Player({ camera });
fps.add(player);
document.body.appendChild(fps.start(player));
```

| | `new FPS()` | `new FPS({ physics: room })` |
| --- | --- | --- |
| the floor (`mass: 0`) | a static body in Bullet | scenery: the room has its own floor |
| the crate (`id: 'crate'`) | a dynamic body in Bullet | drawn where the room has its body named `crate` |
| the `Player` | a capsule moved by its `CharacterController` | this connection's body in the room: its walk direction, jumps and look are sent, and the camera rides where the room has it |
| `fps.world` | the `btDiscreteDynamicsWorld` | throws `UnsupportedPhysicsError` |

`fps.add()` decides by what the entity is:

- a `Player`, or any `CharacterEntity`, is **your own body**. A page steers one; a second is refused.
- a `PhysicEntity` whose `id` is the `key` of one of the room's bodies is **drawn as that body**.
  The key is the name the room's world gives the body, or its number as a string.
- a static body, a `VoxelTerrain`, anything without a body is **scenery**: drawn, never simulated.
- any other dynamic body is **refused** with an `UnsupportedPhysicsError`. A page cannot add a
  body to a room: the room simulates the world it was started with.

The loading screen stays until the room's first state has arrived; `await fps.physics.ready` says
the same to your own code.

## What the room says

What only a room has (the other players, what lies about, counters) is on the provider:

```ts
import { RemotePhysics } from 'marble3/physics';

const room = fps.physics as RemotePhysics;

room.on('body', (body) => {                 // a body is in the world; also called for those already there
  if (body.player?.you) return;             // your own is the Player
  fps.add(new Box({ id: body.key }));       // drawn where the room has it from now on
});
room.on('bodyGone', (body) => fps.remove(fps.entities[body.key]));
room.on('player', (player) => hud.text('score', `${player.counters.score}`));
room.on('item', (item) => { /* something to pick up lies at item.x, item.z */ });
room.on('itemGone', (item, by) => { /* taken, by `by` if anyone */ });
room.on('terrain', ({ columns }) => { /* columns of the ground changed height */ });
room.on('event', (name, data) => { /* an event of the room's game, by its own name */ });
room.on('status', (status) => { /* open, lost, full, idle, replaced, outdated, closed */ });

room.hold('fire');                          // one of room.description.actions, held until hold('fire', false)
```

A `RemoteBody` is a `PoseSource` too: `body.read(position, quaternion)` gives its pose for the
frame being drawn, for an avatar that is not a plain mesh. `room.bodies`, `room.players`,
`room.items` and `room.heights` hold the current state; `room.me` is your own player and
`room.description` what the room said of itself (`tick`, `snap`, `player`, `actions`, `game`).

Counter names, action names, a body's `look`, an item's `kind`, event names and
`description.game` are the room's game's own words. `RemotePhysics` passes them on and reads none
of them: check what an `event` carries before you use it.

## What it does, and does not

**Does:**

1. **Gets the room's state.** It fetches the description, opens the socket, says who it is, and
   keeps `bodies`, `players`, `items` and `heights` current from the room's messages. A dropped
   connection is retried (after 0.5, 1, 2, then 5 s) and comes back into the world as it is then;
   a reloaded tab comes back as the same player, by a token kept in `sessionStorage`. Only the
   difference with what the page already drew is announced, so nothing is drawn twice.
2. **Draws it smoothly.** The room simulates at one rate (60 steps a second, typically), sends
   snapshots at another (20) and the page draws at the display's. Each frame every body is read
   at one moment of the room's time, `delay` behind the newest snapshot, between the two
   snapshots round it: a straight line for positions, the shorter arc for rotations.
3. **Plugs into the engine.** Entities are added, updated and removed as ever; their `update()`
   reads the pose the provider left for them.
4. **Cleans up.** `fps.dispose()` closes the socket, stops every timer and lets go of the entities.

**Does not:**

- simulate anything. There is no Bullet world on the page and the replay is not a prediction: a
  body is never shown where the room did not put it (except 150 ms along its last velocity when a
  snapshot is late).
- know a game. It has no rule, no score and no idea what an action or a counter means.
- decide outcomes. What a touch, a fall or an action does is decided by the room and arrives as
  state. A page that says it collected something has said nothing.
- run a server. Hosting a room, and what its game's rules are, is the room's side.

### What is not supported

These need a collision world on the page, and throw an `UnsupportedPhysicsError` instead of doing
something else quietly:

| | Why | Instead |
| --- | --- | --- |
| `fps.world`, raw Bullet calls | the world is not on this page | `fps.physics` |
| `physics.raycast()`, `computeClosestCollision`, `Crosshair`, `LookAtCursor`, `LaserPointer` | no collision geometry to cast into | cast against what the page draws; or an action the room resolves |
| `fps.registerCollisionCallback()` | contacts happen in the room | the room's rules, reported as `item`, `itemGone`, `player`, `event` |
| `Collectible.enablePickup()` | who picks what up is the room's to say | draw the room's items; listen to `itemGone` |
| `entity.position = …` on a room's body | the room places its bodies | — |
| adding a dynamic body the room does not have | the room's world is the one it was started with | name it after a body of the room, or make it static |

Two things are quiet and worth knowing. `entity.body` still exists on an entity drawn from a room,
in no world: its velocity is zero. And a `CharacterEntity`'s `walkSpeed`, `jumpSpeed`,
`stepHeight` and `controller.grounded` mean nothing there: the room moves the body by its own
rules, from the direction (at most 1 long), the jumps and the look it is sent.

## Latency

Drawing in the past is what makes 20 snapshots a second look continuous, and it is a delay you
choose:

```ts
new FPS({ physics: { url, delay: 75 } });   // ms, 0 to 500; default: two snapshot intervals (100 at 20 Hz)
```

What the player sees after a key press is the network's round trip, plus up to one room step,
plus up to one snapshot interval, plus `delay`. Lowering `delay` shows it sooner and makes a late
or lost snapshot visible as a stutter; nothing here removes the network's share. The player's own
body is drawn like every other: there is no client-side prediction.

A body that moves further than 5 units between two snapshots is cut to its new place, not slid
there (a respawn, a reset). A snapshot that arrives late or twice is dropped. While the
connection is lost bodies stay where they were last seen. `physics.stats` has the numbers to
watch: `rtt`, `snapshots`, `stale`, `lead` (ms of buffer left for your own body), bytes in and out.

## The protocol

A room is one HTTP resource and one WebSocket:

- `GET <room>/world.json`: the description, everything that does not change while the room runs.
  Rates, the bodies with their ids, names, shapes and `look`, the players' body, the terrain's
  columns, the kinds of item, the counters' and actions' names, and `game`, whatever else the
  room's game publishes.
- `<room>/ws`: JSON text messages. The page sends `hello` (with its token, if it has one), `in`
  (what its player holds: a direction, a jump, where it looks, its actions as bits) and `ping`.
  The room sends `welcome` (the whole picture), `add` and `del` (a player's body), `p` (a
  player's counters, actions, or absence), `terrain`, `put` and `take` (items), `e` (a game
  event), `s` (a snapshot of the bodies that moved) and `pong`.

An `in` names no body: a connection moves its own and no other. The types are in
[`src/physics/remote/protocol.ts`](https://github.com/bhirbec/marble3/blob/main/src/physics/remote/protocol.ts),
exported from `marble3/physics/remote`, and
[`messages.json`](https://github.com/bhirbec/marble3/blob/main/src/physics/remote/messages.json)
beside it has one example of every message: Marble3's tests play them into `RemotePhysics`, and a
server's tests should produce them.

## Where the code is

```
src/physics/
  provider.ts        PhysicsProvider: what an FPS asks of its physics
  local.ts           LocalPhysics: Bullet on the page
  world.ts           the Bullet world, raycasts
  remote/
    index.ts         RemotePhysics: the room's state, entities, input
    timeline.ts      the clock and the interpolation
    socket.ts        the connection, its token and its reconnection
    protocol.ts      the messages, as types
    messages.json    the messages, as examples
```

A provider of your own (a recording played back, a worker) implements `PhysicsProvider` and goes
in the same option: `new FPS({ physics: provider })`.
