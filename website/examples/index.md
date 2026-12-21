---
description: "Marble3 examples running live in the page: mining the asteroid of the film SEED as its robot, a voxel platformer, a walkable solar system, an asteroid diamond hunt, a wave shooter, a board game and an instanced crate field, each with its source."
---

# Examples

Every preview on this page is **the real engine, running in the page**: the site consumes
`marble3` as an npm package the way your app would, and nothing is a video. Previews start on
their own as you scroll to them and pause when you scroll away (two draw at a time, one on a
phone). **Play**, on each preview, opens the game on a page of its own: the whole window, with
the controls in your hands.

Each example is one directory under
[`website/demos/`](https://github.com/bhirbec/marble3/tree/main/website/demos) exporting `mount`,
the small contract this page embeds; its [README](https://github.com/bhirbec/marble3/blob/main/website/demos/README.md)
explains it. At its core every one is still the engine's whole integration story: build a world,
`start()` it, mount the element it returns.

## Asteroid mining {#asteroid-mining}

<ExampleStage id="asteroid-mining" />

The asteroid of the film **SEED**, with the robot a tiny capsule built from its hills standing on
the landing floor. Press **Play** and you are inside the robot: walk the basin and the ring of
hills, hold the button to fire the mining lance, and the beam cuts bowls out of the ground. Cut
blocks fly off, and the lit ore in the hills breaks into crystals; walk close and they come to
you. [Watch the film](https://youtu.be/5yCF-AnfY1k) on YouTube.

**Source:** [`website/demos/asteroid-mining/`](https://github.com/bhirbec/marble3/tree/main/website/demos/asteroid-mining): [`index.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/asteroid-mining/index.ts) (the example), [`miner.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/asteroid-mining/miner.ts) (the lance, cuts, crystals and feel), [`quarry.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/asteroid-mining/quarry.ts) (the diggable asteroid), [`figure.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/asteroid-mining/figure.ts) (the robot), [`audio.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/asteroid-mining/audio.ts) (the sounds); the world itself is the film's, in [`youtube/examples/marble3story/seed/`](https://github.com/bhirbec/marble3/tree/main/youtube/examples/marble3story/seed).

Things to notice:

- Digging is the height map going down: `VoxelTerrain.setHeight` lowers a column and rebuilds
  only the collision round it, which now reaches down every exposed face, so a dug pit has walls.
  The terrain stays a height map: hills are cut from above and from the side, never tunnelled.
- The cut blocks are Bullet bodies on that terrain, each streaming only the ground round itself
  (`streamRadius`); a crystal is a `Collectible` that the robot picks up from its own footprint.
- The robot is a `Player` of its own size, 13.6 units tall with its eye at the visor, and it walks
  up ledges of two blocks (`stepHeight`) instead of jumping each one.
- Every sound is synthesized with Web Audio when it plays, and starts only with your first click.
  Head bob follows your stride, and is off when your system asks for reduced motion (**B** turns
  it on or off).

<span id="block-world" class="m3-anchor-alias"></span>

## Voxel world {#voxel-world}

<ExampleStage id="voxel-world" />

Grass blocks hanging at every height up to 210 under a pale blue sky, over a floor of grass. Press
**Play** to start on the largest ledge of floating blocks one jump apart and hop across; fall off
and **R** brings you back. The **Terrain** panel reshapes it: width, seed, the terrain noise, and
each ore's scarcity and scale.

**Source:** [`website/demos/voxel-world/`](https://github.com/bhirbec/marble3/tree/main/website/demos/voxel-world): [`index.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/voxel-world/index.ts) (the world), [`materials.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/voxel-world/materials.ts) (the blocks and ore veins), [`panel.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/voxel-world/panel.ts) (the terrain panel), [`credits.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/voxel-world/credits.ts) (whose textures they are); the six block tiles in [`assets/blocks/`](https://github.com/bhirbec/marble3/tree/main/website/demos/voxel-world/assets/blocks).

Things to notice:

- The noise swings 198 blocks every 10, which asks for about 270,000 blocks. VoxelTerrain gives
  each block type 20,000; the dirt, stone and ore overflow theirs, so the world hides those types
  and only the grass tops float.
- Collision is each column's top block alone, so every floating block is a platform. A jump rises
  1.8 blocks: a ledge one block up, two cells over, is in reach.
- The `MaterialMap` is called for every block's `(x, y, z)`: grass on top, then the first ore whose
  3D simplex noise rises above its scarcity, else dirt. Lower the magnitude in the panel and the
  columns fit again, ores and all.

## Solar system {#solar-system}

<ExampleStage id="solar-system" />

A walkable Solar System: the Sun and the eight planets orbiting on yellow rings under the Milky
Way, the Moon circling Earth, a satellite circling with it, and Voyager 1 far out past the
planets. Nothing is to scale — distances follow the square root of the real ones — so every planet
is a walk away. Press **Play**, walk out to one, aim and click for its facts.

**Source:** [`website/demos/solar-system/`](https://github.com/bhirbec/marble3/tree/main/website/demos/solar-system): [`index.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/solar-system/index.ts) (the world), [`bodies.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/solar-system/bodies.ts) (the planets, spacecraft and their facts), [`planet.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/solar-system/planet.ts) (a planet), [`prop.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/solar-system/prop.ts) (a spacecraft model), [`info-card.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/solar-system/info-card.ts) (the facts card), [`sky.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/solar-system/sky.ts) (the sky), [`credits.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/solar-system/credits.ts) (whose assets these are); textures, sky and models in [`assets/`](https://github.com/bhirbec/marble3/tree/main/website/demos/solar-system/assets).


Things to notice:

- Each planet is a static `PhysicEntity` with a sphere shape — solid, and pickable by the
  `LookAtCursor` ray — that moves itself along its orbit and refreshes its broadphase box with
  `world.updateSingleAabb` so the ray still finds it.
- The spacecraft are `StaticMesh` bodies: the full glTF model is drawn while a decimated proxy is
  the collision shape, both scaled by the same transform.
- The floor is a bare `btStaticPlaneShape` with nothing drawn, so the sky shows under your feet.

## Asteroid world {#asteroid-world}

<ExampleStage id="asteroid-world" />

A field of grey voxel rubble under the Milky Way, the sky slowly wheeling overhead, and a shower
of diamonds tumbling onto the rock. Press **Play**, walk over one or aim at it and click to pick it
up. Every fifth find doubles your speed, and when the field is empty another shower falls.

**Source:** [`website/demos/asteroid-world/`](https://github.com/bhirbec/marble3/tree/main/website/demos/asteroid-world): [`index.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/asteroid-world/index.ts) (the world), [`diamond.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/asteroid-world/diamond.ts) (a diamond), [`materials.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/asteroid-world/materials.ts) (the rubble), [`sky.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/asteroid-world/sky.ts) (the sky), [`credits.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/asteroid-world/credits.ts) (whose sky it is); the sky in [`assets/`](https://github.com/bhirbec/marble3/tree/main/website/demos/asteroid-world/assets).


Things to notice:

- A diamond is a `Collectible`: a dynamic body whose convex-hull shape comes from the gem's own
  geometry, so it falls and tumbles onto the rock like anything else, and is picked up by walking
  over it or clicking it.
- The terrain streams collision bodies around every moving body, the diamonds included, so they
  land on it like the player does.
- The sky is an entity of its own: a box round the camera whose shader shows the Milky Way
  photograph without re-encoding it to sRGB, so the sky is black rather than grey, and turns it a
  little every frame.

## Quick FPS {#quick-fps}

<ExampleStage id="quick-fps" />

An arena of tiled pillars under a low sun, where waves of enemies come for you: red walkers that
bite, flyers that hover overhead and drop a cage on you, now and then a pink brute, and a green
boss on wave 5. Press **Play**, click (or hold) to shoot and **F** to switch between a pistol, a
rocket launcher and a laser. Clear a wave and you heal; a bigger one follows. **Tutorial**, on
the preview, opens [Build an FPS](/tutorials/build-an-fps/), which builds a smaller version of
this game in seven chapters.

**Source:** [`website/demos/quick-fps/`](https://github.com/bhirbec/marble3/tree/main/website/demos/quick-fps): [`index.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/quick-fps/index.ts) (the world), [`terrain.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/quick-fps/terrain.ts) (the arena), [`combat.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/quick-fps/combat.ts) (shooting and waves), [`enemy.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/quick-fps/enemy.ts) and [`flying-enemy.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/quick-fps/flying-enemy.ts) (the enemies), [`weapon.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/quick-fps/weapon.ts) (the guns), [`hud.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/quick-fps/hud.ts) (the screen), [`credits.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/quick-fps/credits.ts) (whose guns they are); the models in [`assets/guns/`](https://github.com/bhirbec/marble3/tree/main/website/demos/quick-fps/assets/guns).

Things to notice:

- An enemy is a `CharacterEntity`, the same body and controller as the player: each frame it
  sets a walk direction at you, and the controller does the rest.
- A shot is `raycastFromCamera`: a [Bullet](https://github.com/bulletphysics/bullet3) ray from the crosshair, whose hit names the entity it
  struck. The gun model is parented to the camera and has no body, so it never blocks the ray.
- The guns are glTF models, Draco-compressed; `GLTFLoader` decodes them with [three.js](https://threejs.org)'s own
  decoder, bundled like any other asset.

## Board scene {#board-scene}

<ExampleStage id="board-scene" />

The board-game recipe: a `Game` looked at from above and the slot-based HUD doing the rest —
a score line up top, a blinking hint, a button below the board, and a dialog when you win. Press
**Play** to score.

**Source:** [`website/demos/board-scene/`](https://github.com/bhirbec/marble3/tree/main/website/demos/board-scene): [`index.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/board-scene/index.ts) (the whole game).


Things to notice:

- Every HUD call upserts by id — `hud.text('score', …)` is called on every click and just
  rewrites the line.
- `--hud-gap` positions `above-center`/`below-center` relative to the board's size; the
  game knows how big its board is, the HUD doesn't. A percentage keeps it inside whatever box
  the game is mounted in.
- The dialog takes the pointer while open; the world underneath is dimmed and unclickable.

## Crate field {#crate-field}

<ExampleStage id="crate-field" />

Over two thousand crates of every height, and balls raining on them. Press **Play** to walk among
them; the line at the top counts the draw calls.

**Source:** [`website/demos/crate-field/`](https://github.com/bhirbec/marble3/tree/main/website/demos/crate-field): [`index.ts`](https://github.com/bhirbec/marble3/blob/main/website/demos/crate-field/index.ts) (the whole scene).

Things to notice:

- Every crate is a static `Box` and every ball a dynamic `Sphere`, built with `{ batch }`: each
  has its body, but the crates are drawn by one `InstancedBatch` and the balls by another. Without
  them the field would cost a draw call per crate, and as many again for the shadows.
- A ball is removed with `fps.remove()` eight seconds after it falls. Its batch moves its last
  instance into the freed slot; the other balls keep drawing where their bodies are.

