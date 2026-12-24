import * as THREE from 'three';

import { PhysicEntity, PhysicEntityOptions } from './entity';
import { convexHullShape } from './object';
import { UnsupportedPhysicsError } from './physics/provider';
import type { FPS } from './index';
import type { Player } from './player';

/**
 * How a `Collectible` is picked up: `'walk'` by coming within reach of it, `'look'` by aiming a
 * `LookAtCursor` at it from up to 4 units and clicking, `'both'` by either.
 */
export type PickupMode = 'walk' | 'look' | 'both';

export interface CollectibleOptions extends Omit<PhysicEntityOptions, 'shape' | 'mass'> {
  /** The item's id, to hand to the inventory on pickup. */
  item: string;
  /** Default `'both'`. */
  pickup?: PickupMode;
  /** Radius of the default icosahedron, and where the walk pickup is measured from. Default 0.5. */
  radius?: number;
  /** How far beyond `radius` the walk pickup reaches, from the player's centre line. Default 1.2. */
  reach?: number;
  /** Default: a random tilt, so it lands off-balance and settles on a face. */
  quaternion?: THREE.QuaternionLike;
}

/**
 * An item lying in the world for the player to pick up. It is a dynamic body that collides as
 * the convex hull of its geometry: spawn it above the ground and it drops and settles.
 *
 * Call `enablePickup()` once it is added. On pickup it calls back and removes itself from the
 * world; it does not touch the inventory, so add the item there in the callback.
 */
export class Collectible extends PhysicEntity {
  readonly item: string;
  /** Set for `'look'` and `'both'`: what makes the item focusable by a `LookAtCursor`. */
  interactRange?: number;
  private mode: PickupMode;
  private pickupRadius: number;
  private collected = false;
  private fps?: FPS;
  private player?: Player;
  private onCollect?: (c: Collectible, player: Player) => void;

  constructor({ item, pickup = 'both', radius = 0.5, reach = 1.2, ...rest }: CollectibleOptions) {
    // Collision shape is the convex hull of the *visual* geometry (not a circumscribing
    // sphere), so the item rests on its actual surface instead of floating on the sphere's
    // larger radius.
    const geometry = rest.geometry ?? new THREE.IcosahedronGeometry(radius);
    // Random initial tilt. A convex shape dropped straight down onto a flat floor lands on
    // whatever feature (face/edge/vertex) faces down at spawn. With no tilt an icosahedron
    // lands squarely on its symmetric bottom *edge* with no sideways torque, so it balances
    // there and Bullet sleeps it mid-teeter — leaving daylight under the angled faces. A random
    // tilt makes it land off-balance so it rolls onto a face and rests flush, no special-casing.
    const quaternion = rest.quaternion ?? new THREE.Quaternion().setFromEuler(
      new THREE.Euler(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI));
    super({
      ...rest,
      mass: 1, // dynamic — falls under gravity and tumbles to rest on a stable face
      shape: convexHullShape(geometry),
      geometry,
      quaternion,
    });
    this.item = item;
    this.mode = pickup;
    this.pickupRadius = radius + reach;
    // PhysicEntity sets a 0.05 collision margin (a skin that inflates the hull); resting on a
    // flat face that margin becomes a thin lit slot between the face and the floor, so trim it.
    this.shape.setMargin(0.0005);
    if (pickup !== 'walk') this.interactRange = 4; // enable the look-at path
  }

  /** Starts watching for a pickup by `player`. `onCollect` runs once, just before the item leaves the world. */
  enablePickup(fps: FPS, player: Player, onCollect: (c: Collectible, player: Player) => void) {
    if (fps.physics?.authority === 'remote') {
      throw new UnsupportedPhysicsError('Collectible.enablePickup', 'who picks what up is decided where the world is simulated: draw the room\'s items, and listen to `itemGone`');
    }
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
