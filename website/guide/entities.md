---
description: "The entities a Marble3 world is built from: GraphicEntity for visuals, PhysicEntity and its ready-made primitives, StaticMesh, InstancedBatch, CharacterEntity and Cleanup."
---

# Entities

Everything placed in a world is an entity. The hierarchy is small:

```
GraphicEntity            visual only — a THREE.Group, an id, update(), dispose()
├── InstancedBatch       + one InstancedMesh drawing many copies of a geometry
└── PhysicEntity         + a Bullet rigid body
    └── CharacterEntity  + a velocity-based CharacterController
        └── Player       + camera, input controllers, inventory
```

## GraphicEntity

The base: owns `three` (a `THREE.Group` you position and add children to), a unique `id`,
an optional per-frame `update(delta, engine)`, and an idempotent `dispose()` that frees
geometry and instance buffers. Materials are **not** disposed — they are often shared
singletons, and freeing them would break the next mount.

Use it directly for anything that renders but never collides: cursors, skyboxes, exhibit
props, a video screen.

## PhysicEntity

Adds a rigid body. You supply the collision `shape` (a [Bullet](https://github.com/bulletphysics/bullet3) shape) and optionally a
`geometry` for the visual — or omit the geometry and add your own visuals to `three`.

```ts
new PhysicEntity({ mass: 0, shape, geometry })  // mass 0 → static
new PhysicEntity({ shape, geometry })           // mass 1 (default) → dynamic
```

Give a body its starting pose in the options, or set `position` before `fps.add()`:

```ts
new Box({ position: new THREE.Vector3(0, 5, -4), quaternion })  // both optional; default origin, unrotated
```

A body added at the origin and moved afterwards overlaps every other body added there. Bullet
builds a broadphase pair for each overlap until the next step, so creating many bodies that way
costs time and WASM memory that grow with the square of the count.

`entity.position = new THREE.Vector3(…)` moves body, motion state and mesh together, at any
time; the body keeps its velocity. The engine stamps
the entity's `id` onto its collision shape, which is how raycasts and collision callbacks
map a [Bullet](https://github.com/bulletphysics/bullet3) hit back to your object.

### Ready-made primitives

`Box`, `Sphere`, `Icosahedron`, `Torus` (from `marble3/object`) build the shape and the
matching geometry from friendly dimensions. The icosahedron and torus collide via a convex
hull of their vertices (`convexHullShape`) — exact for convex geometry, a filled-in solid
for anything with holes.

### StaticMesh

For level geometry from a modeling tool: collision **is** an arbitrary mesh. Pass one object
for both, or a simplified collision proxy plus the full-detail visual:

```ts
new StaticMesh(collisionRoot)          // collide with what you see
new StaticMesh(proxyRoot, visualRoot)  // decimated collider + full visual
```

Instanced geometry is shared, not duplicated: a glTF that places one pillar four times
stores its triangles (and BVH) once, referenced by four compound-shape children.

Rolling or bouncing balls on a triangulated surface such as terrain want `smoothEdges`:

```ts
new StaticMesh(terrain, undefined, { smoothEdges: true })  // or a fold angle in degrees; true is 45
```

[Bullet](https://github.com/bulletphysics/bullet3) collides a body over one triangle with its neighbours' shared edges too, at a tilted
normal, so a ball crossing a flat mesh is kicked sideways or hops. With `smoothEdges`, a contact on
an edge or vertex where the faces meet within the angle is moved onto the face under the body's
centre (normal, and for a `Sphere` both contact points). Edges the mesh ends at and sharper folds
keep [Bullet](https://github.com/bulletphysics/bullet3)'s contact. It uses the WASM instance's one contact-added callback.

## InstancedBatch

Every `PhysicEntity` and `GraphicEntity` mesh is its own draw call, and its own again in the
shadow pass. Past a couple of thousand objects in view, submitting those calls costs more of the
frame than anything else. An `InstancedBatch` draws any number of copies of one geometry and one
material as a single `THREE.InstancedMesh`: one call, plus one per shadow-casting light.

```ts
import { InstancedBatch, pickInstance } from 'marble3/entity';

const crates = new InstancedBatch({ geometry: new THREE.BoxGeometry(1, 1, 1), material: wood, capacity: 2000 });
fps.add(crates);

// A body drawn by the batch: a Box scales the batch's box to its own size.
fps.add(new Box({ width: 1, height: 2.5, depth: 1, mass: 0, position, batch: crates }));
fps.add(new Sphere({ radius: 0.4, position, batch: balls }));  // a batch of a SphereGeometry

// A copy with no body at all: decoration, scenery.
const rock = rocks.add({ position, quaternion, scale });
rock.setPose(newPosition, newQuaternion);
rock.visible = false;
rock.remove();
```

The [crate field](/examples/#crate-field) example runs it: two thousand crates and a rain of balls.

**What a batch decides.** The geometry, the material and `castShadow`/`receiveShadow` belong to
the batch; a `Box` or `Sphere` given both a `batch` and one of these throws rather than ignore it.
A `Box`'s batch must draw a `THREE.BoxGeometry`, a `Sphere`'s a `THREE.SphereGeometry`; any other
`PhysicEntity` passes its `instanceScale`. Objects that differ in geometry or material go in
separate batches, or stay ordinary meshes: both kinds mix freely in one world.

**Transforms.** A dynamic body writes its pose into its instance every frame, a static one when
it is placed or teleported with `position`. A render-only instance moves with `setPose` or
`setTransform`. Keep the batch's own `three` at the origin, unrotated: instances are drawn in its
frame, and bodies are in the world's.

**Visibility.** `entity.three.visible` hides a batched body's instance along with anything added to
its `three`; `instance.visible` does the same for a render-only one. A hidden instance draws
nothing, casts no shadow and is not hit by raycasts.

**Identity.** `entity.instance` is the handle of a batched body, and `handle.entity` leads back.
A handle keeps its identity; its `index`, the slot the GPU draws it from, changes when another
instance is hidden or removed, because the batch keeps drawn slots together. To resolve a [three.js](https://threejs.org)
raycast hit, use `pickInstance(hit)`, not the hit's `instanceId` kept for later. [Bullet](https://github.com/bulletphysics/bullet3) rays
and collision callbacks are unchanged: each body still carries its entity's id.

**Lifetime.** `fps.remove(entity)` frees its body and its instance slot; `handle.remove()` frees
a render-only one. Removing the batch frees its instance buffer and its geometry (pass
`disposeGeometry: false` when the geometry is shared with something else); the material is never
freed, like any entity's. Bodies still in a removed batch stay in the world, undrawn. The batch
starts with room for `capacity` instances and doubles when full.

**Not supported.** The batch is culled as one object, by the bounds of all its instances, so a
batch spread across a large world is drawn whole whenever any of it is in view: split it by area.
Transparent instances are not sorted against each other. There is no per-instance material,
colour, morph or level of detail. Instancing cuts the cost of drawing; a pile of colliding bodies
is limited by the physics step and gains little.

## CharacterEntity

A dynamic body set up the way [Bullet](https://github.com/bulletphysics/bullet3)'s manual recommends for characters: angular factor 0
(can't tip over), no friction or damping, never sleeps — driven by a
[CharacterController](/guide/physics#character-controller) that sets its velocity each frame.
Subclass it for NPCs; `Player` is exactly that plus input and a camera.

## Cleanup

A no-visual entity that runs a callback when the world is disposed — for tearing down
anything you wired up outside the entity system (a timer, a WebSocket, a DOM node):

```ts
fps.add(new Cleanup(() => clearInterval(timer)));
```
