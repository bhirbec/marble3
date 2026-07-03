import * as THREE from 'three';
import * as bullet from 'bullet-ts';

import { PhysicEntity, PhysicEntityOptions } from './entity';
import { convexHullShape } from './object';
import type { FPS } from './index';
import type { Player } from './player';

export type PickupMode = 'walk' | 'look' | 'both';

export interface CollectibleOptions extends Omit<PhysicEntityOptions, 'shape' | 'mass'> {
  item: string;        // inventory item id granted on pickup
  pickup?: PickupMode; // how it's picked up (default 'both')
  radius?: number;     // collision + default visual size (default 0.5)
}

/* A pick-up-able world object. It's a DYNAMIC body so gravity settles it on the ground (spawn
   it a little in the air and let the engine drop it onto the floor/terrain). Two pickup modes:

   - 'walk': a per-frame x/z proximity check. The proximity radius (radius + 1.2) is larger
     than the body's physical contact distance, so walk/both items are collected before the
     player ever bumps them.
   - 'look': set interactRange so the LookAtCursor's physics raycast focuses it; aim + click
     dispatches 'cursorSelect'. (A look-only item is physically solid, like any rigid body.)

   Wire with enablePickup(fps, player, onCollect) after fps.add(this). */
export class Collectible extends PhysicEntity {
  readonly item: string;
  interactRange?: number; // set for look/both — marks it focusable/clickable by the look-at cursor
  private mode: PickupMode;
  private pickupRadius: number;
  private collected = false;
  private fps?: FPS;
  private player?: Player;
  private onCollect?: (c: Collectible, player: Player) => void;

  constructor({ item, pickup = 'both', radius = 0.5, ...rest }: CollectibleOptions) {
    // Collision shape is the convex hull of the *visual* geometry (not a circumscribing
    // sphere), so the item rests on its actual surface instead of floating on the sphere's
    // larger radius.
    const geometry = rest.geometry ?? new THREE.IcosahedronGeometry(radius);
    super({
      ...rest,
      mass: 1, // dynamic — falls under gravity and tumbles to rest on a stable face
      shape: convexHullShape(geometry),
      geometry,
    });
    this.item = item;
    this.mode = pickup;
    this.pickupRadius = radius + 1.2;
    // PhysicEntity sets a 0.05 collision margin (a skin that inflates the hull); resting on a
    // flat face that margin becomes a thin lit slot between the face and the floor, so trim it.
    this.shape.setMargin(0.0005);
    // Random initial tilt. A convex shape dropped straight down onto a flat floor lands on
    // whatever feature (face/edge/vertex) faces down at spawn. With no tilt an icosahedron
    // lands squarely on its symmetric bottom *edge* with no sideways torque, so it balances
    // there and Bullet sleeps it mid-teeter — leaving daylight under the angled faces. A random
    // tilt makes it land off-balance so it rolls onto a face and rests flush, no special-casing.
    const e = new THREE.Euler(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    const q = new THREE.Quaternion().setFromEuler(e);
    const t = this.body.getWorldTransform();
    t.setRotation(new bullet.btQuaternion(q.x, q.y, q.z, q.w));
    this.body.setWorldTransform(t);
    this.body.getMotionState().setWorldTransform(t);
    if (pickup !== 'walk') this.interactRange = 4; // enable the look-at path
  }

  // Wire pickup. Call after fps.add(this) with the player.
  enablePickup(fps: FPS, player: Player, onCollect: (c: Collectible, player: Player) => void) {
    this.fps = fps;
    this.player = player;
    this.onCollect = onCollect;
  }

  // Look pickup: the cursor calls this on click (only fires for look/both — walk-only sets no
  // interactRange, so the cursor never focuses it). Walk pickup is the distance check in update().
  onCursorSelect() { this.collect(); }

  private collect() {
    if (this.collected || !this.player) return;
    this.collected = true;
    this.onCollect?.(this, this.player);
    this.fps?.remove(this); // unregisters physics + disposes
  }

  update(delta: number = 0, engine?: FPS): void {
    super.update(delta, engine); // PhysicEntity dynamic sync: the mesh follows the falling body
    if (this.collected || this.mode === 'look' || !this.player) return;
    const a = this.position;
    const b = this.player.position;
    const dx = a.x - b.x;
    const dz = a.z - b.z;
    if (dx * dx + dz * dz <= this.pickupRadius * this.pickupRadius) this.collect();
  }
}
