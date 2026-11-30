# 3. Enemies

An enemy is a `CharacterEntity`: the same dynamic body and character controller the player
walks with, minus the keyboard. Each frame it points its walk direction at you; the controller
does the walking, and the physics keeps it out of the pillars.

```ts
// src/enemy.ts
import * as THREE from 'three';
import type { FPS } from 'wasmotion';
import * as bullet from 'wasmotion/bullet';
import { CharacterEntity } from 'wasmotion/entity';
import type { Player } from 'wasmotion/player';

export class Enemy extends CharacterEntity {
  hp = 3;
  nextBite = 0;
  private dir = new THREE.Vector3();

  constructor(private target: Player) {
    super({
      shape: new bullet.btSphereShape(0.8),
      geometry: new THREE.IcosahedronGeometry(0.8),
      material: new THREE.MeshStandardMaterial({ color: 0xff3030, emissive: 0xaa0000, emissiveIntensity: 0.35, flatShading: true }),
      mass: 4,
      walkSpeed: 3.5, // slower than the player's 6, so you can outrun them
    });
  }

  get dead() {
    return this.hp <= 0;
  }

  hit() {
    this.hp -= 1;
  }

  update(delta = 0, engine?: FPS) {
    const p = this.target.position;
    const me = this.position;
    const dx = p.x - me.x;
    const dz = p.z - me.z;
    const d = Math.hypot(dx, dz);
    this.controller.setWalkDirection(d > 1.2 ? this.dir.set(dx / d, 0, dz / d) : this.dir.set(0, 0, 0));
    super.update(delta, engine);
  }
}
```

A sphere body (`btSphereShape`) under an icosahedron the same size, a mass of 4 so the player
can't shove it around, and `hit()`, which [part 4](/tutorials/build-an-fps/04-hud) calls when a
shot lands.

Let three of them loose at the arena's edge, in `createGame` after `fps.start(player)`:

```ts
import { Enemy } from './enemy';

for (let i = 0; i < 3; i++) {
  const a = Math.random() * Math.PI * 2;
  const enemy = new Enemy(player);
  enemy.position = new THREE.Vector3(Math.cos(a) * 40, 3, Math.sin(a) * 40);
  fps.add(enemy);
}
```

Reload: three red stones drop onto the floor and roll your way, around the pillars. Run: at 6
units a second you outpace their 3.5. They can't hurt you yet, and you can't hurt them.
