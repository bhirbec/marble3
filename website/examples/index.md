# Examples

Every preview on this page is **the real engine, running in the page**: the site consumes
`wasmotion` as an npm package the way your app would, and nothing is a video. Previews start on
their own as you scroll to them and pause when you scroll away (two draw at a time, one on a
phone). **Play**, on each preview, opens the game on a page of its own: the whole window, with
the controls in your hands.

Each example is one directory under
[`website/demos/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos) exporting `mount`,
the small contract this page embeds; its [README](https://github.com/bhirbec/wasmotion/blob/main/website/demos/README.md)
explains it. At its core every one is still the engine's whole integration story: build a world,
`start()` it, mount the element it returns.

## Solar system {#solar-system}

<ExampleStage id="solar-system" />

Maomi's walkable Solar System, the educational game this engine was first written for: the Sun
and the eight planets orbiting on yellow rings under the Milky Way, the Moon circling Earth, a
satellite circling with it, and Voyager 1 far out past the planets. Nothing is to scale —
distances follow the square root of the real ones — so every planet is a walk away. Press
**Play**, walk out to one, aim and click for its facts. Maomi's links into its other worlds and
its menus are left out.

**Source:** [`website/demos/solar-system/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/solar-system): [`index.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/solar-system/index.ts) (the world), [`bodies.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/solar-system/bodies.ts) (the planets, spacecraft and their facts), [`planet.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/solar-system/planet.ts) (a planet), [`prop.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/solar-system/prop.ts) (a spacecraft model), [`info-card.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/solar-system/info-card.ts) (the facts card), [`credits.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/solar-system/credits.ts) (whose assets these are); textures, sky and models in [`assets/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/solar-system/assets). Ported from [Maomi](https://maomi.ai)'s `app/src/games/space` (its private repository, at `00482fb`).

<ExampleCredits id="solar-system" />

Things to notice:

- Each planet is a static `PhysicEntity` with a sphere shape — solid, and pickable by the
  `LookAtCursor` ray — that moves itself along its orbit and refreshes its broadphase box with
  `world.updateSingleAabb` so the ray still finds it.
- The spacecraft are `StaticMesh` bodies: the full glTF model is drawn while a decimated proxy is
  the collision shape, both scaled by the same transform.
- The floor is a bare `btStaticPlaneShape` with nothing drawn, so the sky shows under your feet.

## Asteroid world {#asteroid-world}

<ExampleStage id="asteroid-world" />

Maomi's Asteroid world: a field of grey voxel rubble under the Milky Way, the sky slowly wheeling
overhead. In Maomi you picked a grade and a topic in a panel at the top left, and every orb you
touched asked a quiz question from its content service. Here the panel and the quiz are gone and
the field holds diamonds: press **Play**, walk over one or aim at it and click to pick it up. As in
Maomi, every fifth find doubles your speed, and when the field is empty another shower falls.

**Source:** [`website/demos/asteroid-world/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/asteroid-world): [`index.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/asteroid-world/index.ts) (the world), [`diamond.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/asteroid-world/diamond.ts) (a diamond), [`materials.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/asteroid-world/materials.ts) (the rubble), [`credits.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/asteroid-world/credits.ts) (whose sky it is); the sky in [`assets/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/asteroid-world/assets). Ported from [Maomi](https://maomi.ai)'s `app/src/games/asteroid` (its private repository, at `00482fb`); the diamond is the cut of Maomi's Gems 2048 gems.

<ExampleCredits id="asteroid-world" />

Things to notice:

- A diamond is a `Collectible`: a dynamic body whose convex-hull shape comes from the gem's own
  geometry, so it falls and tumbles onto the rock like anything else, and is picked up by walking
  over it or clicking it.
- The terrain streams collision bodies around every moving body, the diamonds included, so they
  land on it like the player does.
- The sky is the scene's cube-texture background, turned with `scene.backgroundRotation`.

## Block world {#block-world}

<ExampleStage id="block-world" />

Maomi's block world, its first voxel prototype: grass blocks hanging at every height up to 210
under a pale blue sky, over a floor of grass. Press **Play** to start on the largest ledge of
floating blocks one jump apart and hop across; fall off and **R** brings you back. The **Terrain**
panel reshapes it: width, seed, the terrain noise, and each ore's scarcity and scale. Maomi's ⌂
gate and world menu are left out.

**Source:** [`website/demos/block-world/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/block-world): [`index.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/block-world/index.ts) (the world), [`materials.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/block-world/materials.ts) (the blocks and ore veins), [`panel.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/block-world/panel.ts) (the terrain panel), [`credits.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/block-world/credits.ts) (whose textures they are); the six block tiles in [`assets/blocks/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/block-world/assets/blocks). Ported from [Maomi](https://maomi.ai)'s `app/src/games/minecraft` (its private repository, at `00482fb`).

<ExampleCredits id="block-world" />

Things to notice:

- Maomi's noise swings 198 blocks every 10, which asks for about 270,000 blocks. VoxelTerrain gives
  each block type 20,000, so in Maomi the dirt, stone and ore fail to draw and only the grass tops
  float; the example hides the overflowing types itself to get the same world without a failing draw.
- Collision is each column's top block alone, so every floating block is a platform. A jump rises
  1.8 blocks: a ledge one block up, two cells over, is in reach.
- The `MaterialMap` is called for every block's `(x, y, z)`: grass on top, then the first ore whose
  3D simplex noise rises above its scarcity, else dirt. Lower the magnitude in the panel and the
  columns fit again, ores and all.

## Board scene {#board-scene}

<ExampleStage id="board-scene" />

The board-game recipe: a `Game` looked at from above and the slot-based HUD doing the rest —
a score line up top, a blinking hint, a button below the board, and a dialog when you win. Press
**Play** to score.

**Source:** [`website/demos/board-scene/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/board-scene): [`index.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/board-scene/index.ts) (the whole game).

<ExampleCredits id="board-scene" />

Things to notice:

- Every HUD call upserts by id — `hud.text('score', …)` is called on every click and just
  rewrites the line.
- `--hud-gap` positions `above-center`/`below-center` relative to the board's size; the
  game knows how big its board is, the HUD doesn't. A percentage keeps it inside whatever box
  the game is mounted in.
- The dialog takes the pointer while open; the world underneath is dimmed and unclickable.
