# Voxel world

A 96×96 simplex-noise island under a generated night sky. The terrain renders as
greedy-merged instanced boxes; its physics **streams** — static bodies materialize around
the player as they walk and evaporate behind them.

<ClientOnly><ExampleStage id="voxel-world" /></ClientOnly>

## The whole game

<<< @/demos/voxel-world/index.ts

Things to notice:

- The `MaterialMap` picks grass or rock **per block** from its height — content logic stays
  in your hands, the engine only asks.
- `createSkybox('/assets/skybox/night')` points at a directory following the six-face
  convention; the faces here were generated for this site.
- Try walking to an edge: the island simply ends — heights come from the noise params, and
  a different `seed` is a different island.
