# 2. A player

Swap the fixed camera for someone who can walk, and give them a crosshair.

```ts
// src/game.ts
import * as THREE from 'three';
import { FPS } from 'wasmotion';
import { LookAtCursor } from 'wasmotion/cursor';  // [!code ++]
import { defaultLights } from 'wasmotion/lights';
import { Player } from 'wasmotion/player';        // [!code ++]

import { buildArena, sunset } from './arena';

export const createGame = (): HTMLElement => {
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 4000);
  const fps = new FPS();

  fps.scene.add(defaultLights());
  fps.scene.add(sunset());
  fps.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  fps.renderer.toneMappingExposure = 0.6;
  buildArena(fps);

  const player = new Player({ camera });           // [!code ++]
  player.position = new THREE.Vector3(0, 0, 0);     // [!code ++]
  fps.add(player);                                  // [!code ++]

  const el = fps.start(player);                     // [!code ++]
  fps.add(new LookAtCursor(player));                // [!code ++]
  return el;
};
```

Click the canvas: the mouse is captured, <kbd>WASD</kbd> walks, <kbd>Space</kbd> jumps,
<kbd>Esc</kbd> releases. On a phone (or with `?touch` in the URL) the same code mounts a stick and
a jump button instead. The `LookAtCursor` is the ring in the middle of the screen: it is where a
shot will go.

What you got for free:

- a capsule **rigid body**: the player collides, gets pushed, can't walk through pillars;
- a **character controller** that hugs floors, refuses steep slopes, and jumps only from the
  ground;
- the camera at eye height, its orientation owned by the mouse;
- a respawn guard: walk off the arena's edge and fall far enough, and you're back at the start.

An arena with nobody in it is a walk in the park. [Part 3](/tutorials/build-an-fps/03-physics)
brings the enemies.
