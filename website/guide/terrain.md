---
description: "Voxel terrain in Marble3: a block heightfield from simplex noise, its meshes and materials, physics bodies streamed around moving entities, and the flat Grid floor."
---

# Voxel terrain

`VoxelTerrain` (from `marble3/terrain/voxels`) generates a blocky heightfield from
simplex noise and keeps its physics affordable by **streaming bodies around moving
entities** instead of materializing a rigid body per block.

```ts
const terrain = new VoxelTerrain(
  128,                                        // width (blocks per side)
  materialMap,                                // which material each block gets
  { seed: 31, scale: 60, magnitude: 9, offset: 1 },  // noise params
  'full',                                     // render mode
);
terrain.generate();
fps.add(terrain);
```

## Height map

`generate()` fills `heightMap[x][z]` from seeded simplex noise — deterministic per seed —
then (in `'full'` mode) builds the meshes.

## Meshes

Rendering is one `InstancedMesh` per block type, with an instance for every block that has a
face showing; blocks buried under their neighbours are skipped. A 128×128 map renders in a
handful of instanced draws. Each type holds at most 2 × width² instances, so terrain tall enough
to need more is drawn incomplete. Regenerating (`generate()` again after tweaking `noiseParams`)
disposes the old geometry first — a live tweak UI doesn't leak GPU memory.

## Materials

The `MaterialMap` decides looks per block:

```ts
const materials = {
  types: {
    grass: new THREE.MeshLambertMaterial({ color: 0x4c9f45 }),
    rock:  new THREE.MeshLambertMaterial({ color: 0x8a8577 }),
  },
  getTypeAt(x, y, z, terrain) { return y > 6 ? 'rock' : 'grass'; },
};
```

Materials are shared across instances (and deliberately never disposed by the terrain).

## Streamed physics

Wherever a dynamic entity moves, the terrain materializes static bodies for the columns in a
radius around it (`streamRadius`, 5 cells), and drops the ones nothing is near or that belong to a
body that has left the world. Neighbouring columns of one height merge into a single box, which
reaches from their top down to their lowest neighbour, so every face that is drawn also collides:
a cliff stops the player, a pit has walls. The player walks on solid ground everywhere, but the
world only ever holds a working set of bodies. A small body can ask for less ground round it with
a `streamRadius` property of its own.

## Digging

The height map can change while the game runs. `setHeight(x, z, top)` sets a column and
`lower(x, z, by)` takes blocks off it; the collision of every body near that column is rebuilt on
the next frame. Redrawing is yours: the meshes `generate()` built stay as they were, so a game
that digs draws its own (the [Asteroid mining](/examples/#asteroid-mining) example redraws the
16 × 16 chunks a cut touched). It is a height map still: a column loses blocks from its top, and
nothing can be tunnelled under.

```ts
const hit = /* where the player aimed, in columns */;
terrain.lower(hit.x, hit.z, 2);
```

Render mode `'streamed'` draws **only** those materialized bodies instead of the full mesh —
a live visualization of the physics working set, useful for debugging and tests.

## Grid

`Grid` (from `marble3/terrain/grid`) is the trivial cousin: a flat static plane with a
`GridHelper`, the right floor for demos and playgrounds.
