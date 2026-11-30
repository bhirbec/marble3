# Block world

An island of moss-topped columns over plum soil, with slate, amber and glowing crystal veins
wherever a cliff cuts into the rock. Press **Play** and walk it: click (or <kbd>Q</kbd>) digs the
column under the dot down a block, right click (or <kbd>E</kbd>) builds it up, and
**New island** rolls another seed. On a phone, **Dig** and **Build** sit at the top.

It is a backport of Maomi's voxel sandbox: the same `VoxelTerrain` and the same ore rule — 3D
simplex noise per resource, the first one above its threshold wins. Its look is its own: every
face is painted pixel by pixel at start-up, so there is nothing to download.

<ClientOnly><ExampleStage id="block-world" /></ClientOnly>

## Source

The example is one folder, [`website/demos/block-world/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/block-world): [`index.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/block-world/index.ts) (the game), [`tiles.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/block-world/tiles.ts) (the painted block faces).

Things to notice:

- The `MaterialMap` gets every block's `(x, y, z)` and the terrain: the top block of a column is
  moss, the ones a cliff exposes are whatever the ore noise says.
- A material can be an array of six, one per face — moss on top, soil underneath, a mossy edge
  on the sides.
- Editing is the height map plus two public calls: `generateMeshes()` redraws the blocks, and
  `unregisterPhysics(world)` drops the streamed collision bodies so the next frame streams new
  ones around everything that moves.
