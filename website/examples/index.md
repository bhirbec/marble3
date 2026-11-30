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

The Sun, the eight planets and the Moon with their real surface maps, circling on their orbits.
The preview tours the system; press **Play** to orbit and zoom it yourself, and click or tap a
planet for its facts.

The scene is backported from the walkable Solar System in [Maomi](https://maomi.ai), the
educational game this engine was first written for: its sizes, its square-root distances and its
facts. The planet textures are [Solar System Scope](https://www.solarsystemscope.com/textures/)'s,
under CC BY 4.0 (see [credits](/credits)). The same orrery turns behind the homepage.

**Source:** [`website/demos/solar-system/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/solar-system): [`index.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/solar-system/index.ts) (the game), [`system.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/solar-system/system.ts) (the orrery, also behind the homepage), [`bodies.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/solar-system/bodies.ts) (sizes, distances and facts).

Things to notice:

- A `Game` is the engine without physics: `onFrame` advances the orbits, `orbit` is three's
  `OrbitControls` on the canvas, and `hud.dialog` shows a planet's facts over a dimmed world.
- Picking is an ordinary `THREE.Raycaster` from the click through `game.camera`; a press that
  moved more than a few pixels was a drag, not a click.
- `bodies.ts` is content, kept apart from the code that draws it.

## Asteroid world {#asteroid-world}

<ExampleStage id="asteroid-world" />

A cratered field of grey voxels under a slowly turning nebula, where neon wireframe orbs hop in
the low gravity. Press **Play**, walk into an orb to collect it, and every fifth one doubles
your speed. Catch them all and a new wave falls.

This is Maomi's Asteroid world, backported. In Maomi each orb asked a quiz question from its
content service; here the orbs are the game. Its sky was a Milky Way skybox with no licence on
record, so this one is painted at start-up instead.

**Source:** [`website/demos/asteroid-world/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/asteroid-world): [`index.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/asteroid-world/index.ts) (the game), [`sky.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/asteroid-world/sky.ts) (the painted sky).

Things to notice:

- Each orb gets its own gravity with `body.setGravity()` after `fps.add()` (adding a body gives
  it the world's), and an occasional `applyCentralImpulse` keeps them hopping.
- `registerCollisionCallback(orb, player, …)` fires on contact. The orb is only marked there and
  removed in the next `update`, outside Bullet's contact loop.
- The terrain streams collision bodies around every moving body, the orbs included, so they
  land on it like the player does.

## Block world {#block-world}

<ExampleStage id="block-world" />

An island of moss-topped columns over plum soil, with slate, amber and glowing crystal veins
wherever a cliff cuts into the rock. Press **Play** and walk it: click (or <kbd>Q</kbd>) digs the
column under the dot down a block, right click (or <kbd>E</kbd>) builds it up, and
**New island** rolls another seed. On a phone, **Dig** and **Build** sit at the top.

It is a backport of Maomi's voxel sandbox: the same `VoxelTerrain` and the same ore rule — 3D
simplex noise per resource, the first one above its threshold wins. Its look is its own: every
face is painted pixel by pixel at start-up, so there is nothing to download.

**Source:** [`website/demos/block-world/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/block-world): [`index.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/block-world/index.ts) (the game), [`tiles.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/block-world/tiles.ts) (the painted block faces).

Things to notice:

- The `MaterialMap` gets every block's `(x, y, z)` and the terrain: the top block of a column is
  moss, the ones a cliff exposes are whatever the ore noise says.
- A material can be an array of six, one per face — moss on top, soil underneath, a mossy edge
  on the sides.
- Editing is the height map plus two public calls: `generateMeshes()` redraws the blocks, and
  `unregisterPhysics(world)` drops the streamed collision bodies so the next frame streams new
  ones around everything that moves.

## Board scene {#board-scene}

<ExampleStage id="board-scene" />

The board-game recipe: a `Game` looked at from above and the slot-based HUD doing the rest —
a score line up top, a blinking hint, a button below the board, and a dialog when you win. Press
**Play** to score.

**Source:** [`website/demos/board-scene/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/board-scene): [`index.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/board-scene/index.ts) (the whole game).

Things to notice:

- Every HUD call upserts by id — `hud.text('score', …)` is called on every click and just
  rewrites the line.
- `--hud-gap` positions `above-center`/`below-center` relative to the board's size; the
  game knows how big its board is, the HUD doesn't. A percentage keeps it inside whatever box
  the game is mounted in.
- The dialog takes the pointer while open; the world underneath is dimmed and unclickable.
