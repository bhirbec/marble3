import * as THREE from 'three';
import * as bullet from 'wasmotion/bullet';

import { Enemy, EnemyKind } from './enemy';
import { Cage } from './cage';
import type { FPS } from 'wasmotion';
import type { Player } from 'wasmotion/player';

// Reused native vector for the per-frame vertical velocity (avoid allocating each frame).
const _vel = new bullet.btVector3(0, 0, 0);

const ALTITUDE = 6;      // world y a flyer hovers at (≈8 above the -2 floor) so its cage clears the player
const DROP_RADIUS = 1.1; // horizontal distance to the player within which it releases its cage
                         // (smaller than the cage radius, so a still player lands inside it)

/* The flying enemy: instead of biting (damage 0) it hovers high above the player with flapping wings,
   carrying a cage, and once it's directly overhead it drops the cage — if that lands on the player
   they're trapped (`caught`, which the combat controller turns into a game over). All the flight
   behaviour lives here; the base Enemy handles chase/HP/health-bar. */
export class FlyingEnemy extends Enemy {
  private wings: { l: THREE.Object3D; r: THREE.Object3D };
  private cage = new Cage();
  private t = 0; // seconds alive, drives the wing flap

  constructor(player: Player, kind: EnemyKind, speedScale = 1) {
    super(player, kind, speedScale);
    this.wings = this.buildWings();
    this.three.add(this.cage.group);
  }

  // Press on to get directly overhead before dropping (ground kinds stop at bite range).
  protected get stopDistance(): number { return 0.35; }

  // Before the controller runs: hover toward altitude, flap, and drop the cage when overhead.
  protected preStep(delta: number, engine?: FPS): void {
    this.t += delta;
    const p = this.player.position, me = this.position;

    // Hover: set the vertical velocity now; the controller (super.update) preserves it while driving
    // the horizontal chase.
    const targetY = Math.max(ALTITUDE, p.y + 7);
    const v = this.body.getLinearVelocity();
    const vy = THREE.MathUtils.clamp((targetY - me.y) * 2.5, -5, 5);
    _vel.setValue(v.x(), vy, v.z());
    this.body.setLinearVelocity(_vel);

    const flap = Math.sin(this.t * 14) * 0.6;
    this.wings.l.rotation.z = flap;
    this.wings.r.rotation.z = -flap;

    // Directly above the player and up at altitude → release the cage.
    const d = Math.hypot(p.x - me.x, p.z - me.z);
    if (engine && !this.cage.isDropped && d < DROP_RADIUS && me.y > p.y + 3) {
      this.cage.drop(engine.scene);
    }
  }

  // After the step: fall a dropped cage; if it lands on the player, flag the trap for combat.
  protected postStep(delta: number): void {
    if (this.cage.update(delta, this.player.position)) this.caught = true;
  }

  // Two flat blades either side of the body, pivoting at the body so their tips flap up and down.
  private buildWings(): { l: THREE.Object3D; r: THREE.Object3D } {
    const geo = new THREE.PlaneGeometry(1.1, 0.5);
    const mat = new THREE.MeshStandardMaterial({
      color: this.kind.color,
      emissive: this.kind.emissive,
      emissiveIntensity: 0.4,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    const make = (sign: number) => {
      const pivot = new THREE.Object3D();
      const blade = new THREE.Mesh(geo, mat);
      blade.rotation.x = -Math.PI / 2;                    // lay the plane flat (horizontal blade)
      blade.position.x = sign * (this.kind.radius + 0.5); // extend outward from the body
      pivot.add(blade);
      pivot.position.y = 0.1;
      this.three.add(pivot);
      return pivot;
    };
    return { l: make(-1), r: make(1) };
  }

  dispose(): void {
    if (this.disposed) return;
    this.cage.dispose();
    super.dispose();
  }
}
