import * as THREE from 'three';
import * as bullet from 'wasmotion/bullet';

import { CharacterEntity } from 'wasmotion/entity';
import { HealthBar } from './health-bar';
import type { FPS } from 'wasmotion';
import type { Player } from 'wasmotion/player';

const RED_HP = 3; // the baseline; other kinds are multiples of this

/* An enemy archetype: its stats and look. Damage order (dealt to the player per bite):
   green > pink > red > flyer(0). Health: red is the baseline, pink 10×, green 50×. The flyer differs in
   behaviour, not just stats — it's a FlyingEnemy subclass (see flying-enemy.ts). */
export interface EnemyKind {
  id: 'red' | 'flyer' | 'pink' | 'green';
  hp: number;
  damage: number;      // hit points taken off the player per bite (0 for the flyer — it drops a cage)
  color: number;
  emissive: number;
  radius: number;      // body size (also drives mass + bar width + reach)
  mass: number;        // heavier => big enemies barely get shoved
  walkSpeed: number;   // base horizontal speed (scaled up as waves get harder)
}

export const ENEMY_KINDS: Record<EnemyKind['id'], EnemyKind> = {
  red: {
    id: 'red',
    hp: RED_HP,
    damage: 8,
    color: 0xff3030,
    emissive: 0xaa0000,
    radius: 0.8,
    mass: 4,
    walkSpeed: 3.5,
  },
  // The flyer bites for nothing — it drops a cage on the player instead (see FlyingEnemy).
  flyer: {
    id: 'flyer',
    hp: RED_HP,
    damage: 0,
    color: 0xff6a2a,
    emissive: 0xb23000,
    radius: 0.7,
    mass: 3,
    walkSpeed: 4.4,
  },
  pink: {
    id: 'pink',
    hp: RED_HP * 10,
    damage: 18,
    color: 0xff5bd0,
    emissive: 0xc21094,
    radius: 1.6,
    mass: 18,
    walkSpeed: 2.7,
  },
  green: {
    id: 'green',
    hp: RED_HP * 50,
    damage: 35,
    color: 0x46e24e,
    emissive: 0x14882a,
    radius: 2.6,
    mass: 60,
    walkSpeed: 2.1,
  },
};

/* A hostile that chases the player on the ground and dies after enough hits. Reuses CharacterEntity +
   its CharacterController (dynamic body, angular factor 0): each frame chase() steers straight at the
   player. `hit()` drops HP and updates the floating health bar; the combat controller reaps it once
   `dead` and reads `damage`/`attackRange`/`nextBite` to bite the player. Subclasses that need extra
   per-frame behaviour (the flyer) override stopDistance + the preStep/postStep hooks. */
export class Enemy extends CharacterEntity {
  readonly kind: EnemyKind;
  readonly damage: number;
  readonly attackRange: number;
  hp: number;
  readonly maxHp: number;
  dead = false;
  caught = false; // set by a FlyingEnemy when its cage lands on the player → combat ends the game
  nextBite = 0;   // performance.now() timestamp the combat controller gates bites on
  private _dir = new THREE.Vector3();
  private health: HealthBar;

  constructor(protected player: Player, kind: EnemyKind, speedScale = 1) {
    super({
      shape: new bullet.btSphereShape(kind.radius),
      geometry: new THREE.IcosahedronGeometry(kind.radius),
      material: new THREE.MeshStandardMaterial({
        color: kind.color,
        emissive: kind.emissive,
        emissiveIntensity: 0.35,
        flatShading: true,
      }),
      mass: kind.mass,
      walkSpeed: kind.walkSpeed * speedScale, // slower than the player (6) so you can kite them
    });
    this.kind = kind;
    this.hp = kind.hp;
    this.maxHp = kind.hp;
    this.damage = kind.damage;
    this.attackRange = kind.radius + 1.4; // bigger enemies reach the player from further out

    // Floating health bar (billboard, occluded by walls). Scaled to the enemy so big ones get a big bar.
    this.health = new HealthBar(1.0 + kind.radius * 0.7, kind.radius + 0.7);
    this.three.add(this.health.mesh);
  }

  // Take a hit: flash, update the bar, and mark dead at 0 HP (the controller does the removal).
  hit(dmg = 1) {
    if (this.dead) return;
    this.hp -= dmg;
    const m = this.mesh?.material as THREE.MeshStandardMaterial | undefined;
    if (m) {
      m.emissiveIntensity = 0.85;
      setTimeout(() => { if (!this.disposed) m.emissiveIntensity = 0.35; }, 60);
    }
    this.health.set(Math.max(0, this.hp) / this.maxHp);
    if (this.hp <= 0) this.dead = true;
  }

  update(delta: number = 0, engine?: FPS): void {
    if (!this.dead) {
      this.chase();
      this.preStep(delta, engine); // subclass hook, before the controller runs (see FlyingEnemy)
    }
    super.update(delta, engine);   // controller + mesh sync
    this.postStep(delta, engine);  // subclass hook, after the step
    this.health.faceCamera(this.player.camera); // keep the bar flat-on to the player
  }

  // Horizontal distance to the player at which this kind stops closing in (subclasses may override).
  protected get stopDistance(): number { return 1.2; }

  // Steer straight at the player on the floor plane, stopping once within stopDistance.
  protected chase() {
    const p = this.player.position, me = this.position;
    const dx = p.x - me.x, dz = p.z - me.z;
    const d = Math.hypot(dx, dz);
    if (d > this.stopDistance) this._dir.set(dx / d, 0, dz / d);
    else this._dir.set(0, 0, 0);
    this.controller.setWalkDirection(this._dir);
  }

  // Extra per-frame behaviour for subclasses; no-ops for a plain ground enemy. preStep runs before the
  // controller (so it can set velocity it will preserve), postStep after the physics step.
  protected preStep(_delta: number, _engine?: FPS): void {}
  protected postStep(_delta: number, _engine?: FPS): void {}

  dispose(): void {
    if (this.disposed) return;
    this.health.dispose();
    super.dispose();
  }
}
