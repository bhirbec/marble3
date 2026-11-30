# 1. An arena

Four parts from an empty Vite app to the [Quick FPS](/examples/#quick-fps) example: an arena
under a low sun, a player, enemies that chase you, and a gun to stop them. Every step below is a
complete, runnable state of the game. The tutorial assumes you followed
[Getting started](/guide/getting-started): package installed, the two Vite settings in place.

## The shell

A game is a function returning an element, so the shell is three lines:

```ts
// src/main.ts
import { createGame } from './game';

document.body.appendChild(createGame());
```

Give the page a full-viewport body (`html, body { height: 100%; margin: 0 }`): the engine sizes
its canvas to the window.

## The arena

A floor and a grid of pillars, all static boxes (`mass: 0`), and a sky that three.js draws with a
shader, so there is no image to load:

```ts
// src/arena.ts
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import type { FPS } from 'wasmotion';
import { Box } from 'wasmotion/object';

export const sunset = () => {
  const sky = new Sky();
  sky.scale.setScalar(2000);
  const u = sky.material.uniforms;
  u.turbidity.value = 8;
  u.rayleigh.value = 2.5;
  u.sunPosition.value.setFromSphericalCoords(1, THREE.MathUtils.degToRad(87), THREE.MathUtils.degToRad(200));
  return sky;
};

export const buildArena = (fps: FPS) => {
  const material = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.6 });

  const floor = new Box({ width: 100, height: 20, depth: 100, mass: 0, material });
  floor.position = new THREE.Vector3(0, -12, 0); // its top is at y = -2
  fps.add(floor);

  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      if (i === 0 && j === 0) continue; // keep the middle clear: that's where you start
      const pillar = new Box({ width: 8, height: 10, depth: 8, mass: 0, material });
      pillar.position = new THREE.Vector3(i * 20, 1, j * 20);
      fps.add(pillar);
    }
  }
};
```

## A first look

```ts
// src/game.ts
import * as THREE from 'three';
import { FPS } from 'wasmotion';
import { defaultLights } from 'wasmotion/lights';

import { buildArena, sunset } from './arena';

export const createGame = (): HTMLElement => {
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 4000);
  const fps = new FPS();

  fps.scene.add(defaultLights());
  fps.scene.add(sunset());
  fps.renderer.toneMapping = THREE.ACESFilmicToneMapping; // the sky is in physical units
  fps.renderer.toneMappingExposure = 0.6;
  buildArena(fps);

  camera.position.set(0, 30, 60);
  camera.lookAt(0, 0, 0);
  return fps.start({ camera }); // a fixed camera for now: no player yet
};
```

Run `vite`: the arena sits under an evening sky, lit and shadowed. `start({ camera })` runs the
same world loop without a player; [part 2](/tutorials/build-an-fps/02-player) puts you in it.
