# 4. Shooting and waves

The last part turns the chase into a game: a gun in your hand, shots that land, enemies that bite
back, and a bigger wave each time the arena is clear.

## A gun

The model is the example's “Sci-fi Gun” by
[Harry_L](https://sketchfab.com/3d-models/sci-fi-gun-53b158b0d5a54b4491b09d1fb3058e29), licensed
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): you may ship it, crediting its
author. Copy two things into your app's `public/` folder:

- [`sci-fi-gun.glb`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/quick-fps/assets/guns/sci-fi-gun.glb)
  from the example's `assets/guns/`;
- `node_modules/three/examples/jsm/libs/draco/`, as `public/draco/`: the model's geometry is
  Draco-compressed, and this is three.js's decoder for it.

```ts
// src/gun.ts
import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/'));

// "Sci-fi Gun" by Harry_L (sketchfab.com/3d-models/sci-fi-gun-53b158b0d5a54b4491b09d1fb3058e29), CC BY 4.0.
export const loadGun = async (camera: THREE.Camera) => {
  const gltf = await loader.loadAsync('/sci-fi-gun.glb');
  const meshes: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  const gun = new THREE.Group();
  for (const mesh of meshes) {
    mesh.rotateY(-Math.PI / 2);
    mesh.rotateZ(-Math.PI / 20);
    mesh.scale.setScalar(0.001);
    mesh.position.set(0.5, -0.5, -0.75);
    gun.add(mesh);
  }
  camera.add(gun); // a child of the camera: it follows your view, and has no body to block a shot
};
```

The gun is a child of the camera, not an entity: it has no body, so it never stands between you
and what you shoot at.

## Combat

One entity runs the fight. It has no body or mesh of its own; `fps.add` gives it an `update()`
every frame and its `dispose()` on the way out.

```ts
// src/combat.ts
import * as THREE from 'three';
import type { FPS } from 'wasmotion';
import { GraphicEntity } from 'wasmotion/entity';
import { raycastFromCamera } from 'wasmotion/physics';
import type { Player } from 'wasmotion/player';

import { Enemy } from './enemy';
import { loadGun } from './gun';

export class Combat extends GraphicEntity {
  private enemies: Enemy[] = [];
  private wave = 0;
  private kills = 0;
  private hp = 100;
  private over = false;

  constructor(private fps: FPS, private player: Player) {
    super();
    loadGun(player.camera);
    document.addEventListener('mousedown', this.shoot);
    this.nextWave();
  }

  private shoot = (e: MouseEvent) => {
    if (e.button !== 0 || this.over) return;
    const { collision } = raycastFromCamera(this.player.camera, this.fps.world);
    const hit = collision?.entityId ? this.fps.entities[collision.entityId] : undefined;
    if (hit instanceof Enemy) hit.hit();
  };

  private nextWave() {
    this.wave++;
    this.hp = 100;
    for (let i = 0; i < 2 + this.wave; i++) {
      const a = Math.random() * Math.PI * 2;
      const enemy = new Enemy(this.player);
      enemy.position = new THREE.Vector3(Math.cos(a) * 40, 3, Math.sin(a) * 40);
      this.fps.add(enemy);
      this.enemies.push(enemy);
    }
    this.show();
  }

  private show() {
    this.fps.hud.text('status', `Wave ${this.wave} · ${this.enemies.length} left · ${this.kills} kills · ❤ ${this.hp}`, 'top');
  }

  update() {
    if (this.over) return;

    // Bites: an enemy within reach takes 8 health, at most once every 850 ms.
    const now = performance.now();
    const p = this.player.position;
    for (const e of this.enemies) {
      if (Math.hypot(e.position.x - p.x, e.position.z - p.z) > 2.2 || now < e.nextBite) continue;
      e.nextBite = now + 850;
      this.hp -= 8;
      this.show();
    }
    if (this.hp <= 0) return this.lose();

    // The dead leave; an empty arena brings the next wave.
    const dead = this.enemies.filter((e) => e.dead);
    if (!dead.length) return;
    for (const e of dead) this.fps.remove(e);
    this.kills += dead.length;
    this.enemies = this.enemies.filter((e) => !e.dead);
    if (this.enemies.length) this.show();
    else this.nextWave();
  }

  private lose() {
    this.over = true;
    for (const e of this.enemies) this.fps.remove(e);
    this.enemies = [];
    document.exitPointerLock();
    this.fps.hud.dialog({
      title: 'You died',
      lines: [`Wave ${this.wave}, ${this.kills} kills.`],
      onClose: () => {
        this.fps.hud.dialog(null);
        this.wave = 0;
        this.kills = 0;
        this.over = false;
        this.nextWave();
      },
    });
  }

  dispose() {
    document.removeEventListener('mousedown', this.shoot);
    super.dispose();
  }
}
```

A shot is `raycastFromCamera`: a Bullet ray from the middle of the screen. The closest body it
hits comes back with the id of its entity, and `fps.entities` turns that into the enemy to hit.
The HUD line is `hud.text`: every call rewrites it by id, with no element to keep. The dialog
takes the pointer, so the click that closes it doesn't fire a shot behind it.

## The finished game

`createGame` hands the fight to `Combat` (the loop of part 3 moves into its `nextWave`):

```ts
// src/game.ts
import * as THREE from 'three';
import { FPS } from 'wasmotion';
import { LookAtCursor } from 'wasmotion/cursor';
import { defaultLights } from 'wasmotion/lights';
import { Player } from 'wasmotion/player';

import { buildArena, sunset } from './arena';
import { Combat } from './combat';

export const createGame = (): HTMLElement => {
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 4000);
  const fps = new FPS();

  fps.scene.add(defaultLights());
  fps.scene.add(sunset());
  fps.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  fps.renderer.toneMappingExposure = 0.6;
  buildArena(fps);

  const player = new Player({ camera });
  player.position = new THREE.Vector3(0, 0, 0);
  fps.add(player);

  const el = fps.start(player);
  fps.add(new LookAtCursor(player));
  fps.add(new Combat(fps, player));
  return el;
};
```

Click to shoot. Three hits kill an enemy, three bites cost you a quarter of your health, and each
cleared wave heals you and sends one more enemy than the last.

## Where to go next

The [Quick FPS](/examples/#quick-fps) example is this game grown up, in
[`website/demos/quick-fps/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/quick-fps):

- three guns, with **F** to switch, a muzzle flash, tracers and impact sparks (`weapon.ts`,
  `shot-effects.ts`);
- floating health bars over the enemies, and pink brutes and a green boss among them (`enemy.ts`,
  `health-bar.ts`);
- flyers that hover over you and drop a cage (`flying-enemy.ts`, `cage.ts`);
- its own screen, with FIRE and switch buttons on phones (`hud.ts`);
- a tiled floor drawn by a shader (`terrain.ts`).

The other [examples](/examples/) are complete games too, one folder each; the
[board scene](/examples/#board-scene) shows the `Game` class this tutorial didn't use, and
[Mobile](/guide/mobile) adds the rotate prompt and fullscreen button for phones.
