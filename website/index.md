---
layout: home

home:
  over: A lightweight 3D game engine
  text: Small <em>3D</em> games <span>for the web</span>
  tagline: A lightweight 3D game engine for people making small browser games. Write TypeScript on <a href="https://threejs.org" target="_blank" rel="noreferrer">Three.js</a>; <a href="https://github.com/bulletphysics/bullet3" target="_blank" rel="noreferrer">Bullet</a> physics runs as WebAssembly. An FPS player with desktop and touch controls, voxel terrain and a DOM HUD come in the box.
  install: npm install marble3
  actions:
    - text: Get started
      link: /guide/getting-started
    - text: Examples
      link: /examples/
    - text: Build an FPS →
      link: /tutorials/build-an-fps/
  facts:
    - k: Language
      v: TypeScript
    - k: Rendering
      v: <a href="https://threejs.org" target="_blank" rel="noreferrer">Three.js</a>
    - k: Physics
      v: <a href="https://github.com/bulletphysics/bullet3" target="_blank" rel="noreferrer">Bullet</a> via <a href="https://github.com/kripken/ammo.js" target="_blank" rel="noreferrer">Ammo.js</a> + <a href="https://github.com/bhirbec/ammo-ts" target="_blank" rel="noreferrer">ammo-ts</a>
    - k: Licence
      v: MIT
  # What each art direction's live scene is, under it.
  scenes:
    prism: The break. Glass marbles at half speed. Click to break again.
    wireframe: debug draw, live. What the physics engine sees.
    riso: Chain reaction. Dominoes, printed live in two inks.
    flat: Three steps. Flat colour, real gravity.
    arcade: Move the pointer to tilt the board. Collect the coins.

cardsTitle: In the box
cards:
  - key: game
    title: A game is () => HTMLElement
    details: new FPS(), add entities, start(player) — you get back a container element. Mount it anywhere; disposeGame(el) tears everything down, physics included.
  - key: physics
    title: Bullet physics in WebAssembly
    details: Dynamic bodies, a velocity-based character controller, raycasts and collision callbacks, on the <a href="https://github.com/bulletphysics/bullet3" target="_blank" rel="noreferrer">Bullet</a> engine, compiled to WASM by <a href="https://github.com/kripken/ammo.js" target="_blank" rel="noreferrer">Ammo.js</a> and typed by <a href="https://github.com/bhirbec/ammo-ts" target="_blank" rel="noreferrer">ammo-ts</a>. Box, Sphere, convex hulls and static meshes.
  - key: input
    title: Desktop and touch, same game
    details: Pointer-lock WASD on desktop; a stick, swipe-look and jump button on phones. The Player picks the right controller by itself.
  - key: terrain
    title: Voxel terrain
    details: Simplex-noise heightmaps with greedy block merging, and physics that streams in around moving entities instead of materializing the whole map.
  - key: hud
    title: HUD without a framework
    details: Slot-based screen chrome — score lines, bars, hints, banners, buttons, dialogs — plain DOM, styled inline, disposed with the game.
  - key: package
    title: Small on purpose
    details: About 4k lines of TypeScript and one npm package — <a href="https://threejs.org" target="_blank" rel="noreferrer">Three.js</a> installs with it and the <a href="https://github.com/bulletphysics/bullet3" target="_blank" rel="noreferrer">Bullet</a> WebAssembly ships inside it. No CSS files, no assets to copy.
---

## A game in one function

```ts
import * as THREE from 'three';
import { FPS } from 'marble3';
import { Player } from 'marble3/player';
import { Box } from 'marble3/object';
import { Grid } from 'marble3/terrain/grid';
import { defaultLights } from 'marble3/lights';

export const createGame = (): HTMLElement => {
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 4000);
  const fps = new FPS();
  fps.scene.add(defaultLights());
  fps.add(new Grid(100));
  const crate = new Box();
  crate.position = new THREE.Vector3(0, 5, -4);
  fps.add(crate);
  const player = new Player({ camera });
  fps.add(player);
  return fps.start(player);
};
```

Install it with `npm install marble3` (or `yarn add marble3`); the
[getting-started guide](/guide/getting-started) covers the setup, including the two Vite
settings that projects on Vite 7 or older need.

## Live, in this page

The [Asteroid world](/examples/#asteroid-world) example, running on the engine right here. Press
**Play** for the full game, or see [all the examples](/examples/).

<ExampleStage id="asteroid-world" />

## Physics: Bullet, through Ammo.js and ammo-ts

Marble3's physics engine is [Bullet](https://github.com/bulletphysics/bullet3), the C++ engine.
It reaches the browser through [Ammo.js](https://github.com/kripken/ammo.js), which compiles Bullet
to WebAssembly with Emscripten, and reaches TypeScript through
**[ammo-ts](https://github.com/bhirbec/ammo-ts)**, its companion project by the same author:
TypeScript bindings for Ammo.js, packaged as one typed ESM namespace that boots the WASM with a
top-level `await`, so it is ready before any importer runs. Marble3 ships a copy of ammo-ts inside
the package, as `marble3/bullet` — there is nothing else to install or initialise.

On top of that, Marble3 builds and frees the dynamics world, turns entities into rigid bodies,
and adds the character controller, raycasts and collision callbacks — while `fps.world` stays
the real `btDiscreteDynamicsWorld` for anything the wrappers don't cover. See
[Physics](/guide/physics).

ammo-ts is a fork of [giniedp/ammojs-typed](https://github.com/giniedp/ammojs-typed) (MIT);
[Bullet](https://github.com/bulletphysics/bullet3) and Ammo.js are under the zlib license. Marble3 itself is MIT.
