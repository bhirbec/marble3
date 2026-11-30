---
layout: home

hero:
  name: <span class="wm-wasm">Wasm</span><span class="wm-otion">otion</span>
  text: Small 3D games for the web
  tagline: A lightweight 3D game engine for people making small browser games. Write TypeScript on Three.js; Bullet physics runs as WebAssembly. An FPS player with desktop and touch controls, voxel terrain and a DOM HUD come in the box.
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Example gallery
      link: /examples/
    - theme: alt
      text: Build an FPS →
      link: /tutorials/build-an-fps/01-world

cards:
  - icon: game
    title: A game is () => HTMLElement
    details: new FPS(), add entities, start(player) — you get back a container element. Mount it anywhere; disposeGame(el) tears everything down, physics included.
  - icon: physics
    title: Bullet physics in WebAssembly
    details: Dynamic bodies, a velocity-based character controller, raycasts and collision callbacks, on the Bullet engine compiled to WASM. Box, Sphere, convex hulls and static meshes.
  - icon: input
    title: Desktop and touch, same game
    details: Pointer-lock WASD on desktop; a stick, swipe-look and jump button on phones. The Player picks the right controller by itself.
  - icon: terrain
    title: Voxel terrain
    details: Simplex-noise heightmaps with greedy block merging, and physics that streams in around moving entities instead of materializing the whole map.
  - icon: hud
    title: HUD without a framework
    details: Slot-based screen chrome — score lines, bars, hints, banners, buttons, dialogs — plain DOM, styled inline, disposed with the game.
  - icon: package
    title: Small on purpose
    details: About 4k lines of TypeScript and one npm package — Three.js installs with it and the Bullet WebAssembly ships inside it. No CSS files, no assets to copy.
---

## A game in one function

```ts
import * as THREE from 'three';
import { FPS } from 'wasmotion';
import { Player } from 'wasmotion/player';
import { Box } from 'wasmotion/object';
import { Grid } from 'wasmotion/terrain/grid';
import { defaultLights } from 'wasmotion/lights';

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

Install it with `npm install wasmotion` (or `yarn add wasmotion`); the
[getting-started guide](/guide/getting-started) covers the setup, including the two Vite
settings that projects on Vite 7 or older need.

## Live, in this page

The [Space world](/examples/space-world) example, running on the engine right here. Press
**Explore** to play it full screen, or browse the [gallery](/examples/) for the other six.

<ClientOnly><ExampleStage id="space-world" /></ClientOnly>

## Physics: Bullet, compiled to WebAssembly

[Bullet](https://github.com/bulletphysics/bullet3) is the C++ physics engine;
[ammo.js](https://github.com/kripken/ammo.js) compiles it to WebAssembly with Emscripten.
Wasmotion gets it through **[bullet-ts](https://github.com/bhirbec/bullet-ts)**, its companion
project, maintained by the same author: the ammo.js WASM build packaged as one typed ESM namespace
that boots its WASM with a top-level `await`, so it is ready before any importer runs. Wasmotion
ships a copy of it inside the package, as `wasmotion/bullet` — there is nothing else to install
or initialise.

On top of that, Wasmotion builds and frees the dynamics world, turns entities into rigid bodies,
and adds the character controller, raycasts and collision callbacks — while `fps.world` stays
the real `btDiscreteDynamicsWorld` for anything the wrappers don't cover. See
[Physics](/guide/physics).

bullet-ts is a fork of [giniedp/ammojs-typed](https://github.com/giniedp/ammojs-typed) (MIT);
Bullet and ammo.js are under the zlib license. Wasmotion itself is MIT.
