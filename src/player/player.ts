import * as THREE from 'three';
import * as bullet from '../bullet';

import { CharacterEntity } from '../entity';
import { Inventory } from '../inventory';
import { DesktopController } from './desktop-controller';
import { MobileController } from './mobile-controller';
import type { FPS } from '../index';

const ZERO = new THREE.Vector3();
// Scratch for reading the camera's yaw each frame (YXZ so .y is the yaw component).
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

// Pick the mobile controller on touchscreens (or when forced via `?touch`, for testing on desktop);
// otherwise the desktop controller. Desktop keeps WASD + mouse-look untouched. Guarded so the
// module can be imported outside a browser (static site generation) — there it is just false.
export const TOUCH_ENABLED =
  typeof window !== 'undefined' &&
  ((typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ||
    'ontouchstart' in window ||
    new URLSearchParams(location.search).has('touch'));

export interface PlayerOptions {
  camera: THREE.PerspectiveCamera;
  radius?: number;    // capsule radius (default 0.4)
  forceTouch?: boolean; // override the TOUCH_ENABLED autodetection (mobile vs desktop controls)
  walkSpeed?: number; // units/second (default 6)
}

// Capsule cylinder segment (total height ≈ HEIGHT + 2*radius). A capsule is the Bullet
// manual's recommended character shape — more upright/human than a sphere and it doesn't
// catch on edges. Y-axis aligned; angularFactor 0 keeps it upright.
const CAPSULE_HEIGHT = 1.0;

// Respawn the player when it falls this many units below its captured spawn (i.e. walked off a
// finite platform). Relative to the spawn, not an absolute Y, so it's world-agnostic; generous so
// deep-but-legit terrain doesn't false-trigger.
const FALL_RESET_DROP = 30;
// Respawn a little above the captured spawn so the player drops back in cleanly (and is never
// re-embedded in the floor) rather than popping in exactly at ground level.
const RESPAWN_RISE = 2;

export class Player extends CharacterEntity {
  camera: THREE.PerspectiveCamera;
  inputController: PlayerInput;
  readonly inventory = new Inventory();
  // Camera eye height above the capsule *centre*. The camera is not parented to the body
  // (see constructor), so update() copies the body position onto it and adds this offset.
  private readonly eyeOffset: number;
  // Respawn point for fall-recovery: captured lazily as the first spot the player lands on
  // (undefined until then). See update().
  private spawn?: THREE.Vector3;

  constructor(opts: PlayerOptions) {
    const radius = opts.radius ?? 0.4;
    // Visual is a red wireframe capsule matching the collision shape (debug body — PhysicEntity
    // builds + adds the mesh). Shadows off. (TODO: drop the debug mesh.)
    super({
      shape: new bullet.btCapsuleShape(radius, CAPSULE_HEIGHT),
      walkSpeed: opts.walkSpeed,
      geometry: new THREE.CapsuleGeometry(radius, CAPSULE_HEIGHT),
      material: new THREE.MeshBasicMaterial({ color: 0xff0000, wireframe: true }),
      castShadow: false,
      receiveShadow: false,
    });
    this.camera = opts.camera;
    // Keep the eye at the same height above the floor as the old sphere player (which put the
    // eye 2.0 above the floor = 0.5 radius + 1.5 camera). The capsule centre rests
    // (HEIGHT/2 + radius) above the floor, so place the camera the remainder above the centre.
    this.eyeOffset = 2.0 - (CAPSULE_HEIGHT / 2 + radius);

    // Player controls: touchscreen → MobileController, otherwise the desktop DesktopController.
    this.inputController = (opts.forceTouch ?? TOUCH_ENABLED) ? new MobileController(this.camera) : new DesktopController(this.camera);

    // The camera is intentionally NOT parented to the body. PointerLockControls owns the camera's
    // *world* orientation; nesting it under the (yawing) body would compose the body's yaw on top
    // of the camera's own — doubling the horizontal look — and, because that body yaw quaternion is
    // un-normalized, inject a scale/shear that reads as a zoom when looking up/down. Instead update()
    // rides the camera on the body's position each frame while PLC keeps sole control of the look.
  }

  // Feed input to the controller, then let CharacterEntity.update() do the movement.
  update(delta: number = 0, engine?: FPS): void {
    const ic = this.inputController;
    if (ic.isLocked()) { // "captured" (desktop: pointer locked; mobile: enabled) → move; else stand still
      ic.update(delta); // per-frame look (desktop: no-op; mobile: apply the look-swipe)
      if (ic.wantsJump()) this.controller.jump();
      const walk = ic.direction();
      if (walk.lengthSq() > 0) walk.normalize(); // unit direction; controller applies walkSpeed
      this.controller.setWalkDirection(walk);
    } else {
      this.controller.setWalkDirection(ZERO); // not captured -> stand still
    }

    super.update(delta, engine);

    // Fall-recovery: remember the first spot we land on, then if we ever fall far below it (walked
    // off a finite platform), teleport back to it so we don't fall forever. No-op on worlds with an
    // infinite floor (they never fall). Runs before the camera-ride so the reset shows this frame.
    if (!this.spawn) {
      if (this.controller.grounded) this.spawn = this.three.position.clone();
    } else if (this.three.position.y < this.spawn.y - FALL_RESET_DROP) {
      // Reappear a little above the spawn and drop in (setter zeroes body velocity + syncs
      // this.three.position); reset() clears the controller's accumulated fall speed.
      this.position = new THREE.Vector3(this.spawn.x, this.spawn.y + RESPAWN_RISE, this.spawn.z);
      this.controller.reset();
    }

    // Ride the camera on the body: copy the body's (physics-driven) position and add the eye
    // height. Since the camera is unparented, its local transform IS its world transform, so PLC
    // keeps sole, un-scaled control of the look orientation (see constructor).
    const p = this.three.position;
    this.camera.position.set(p.x, p.y + this.eyeOffset, p.z);

    // Body yaw follows the camera yaw. Read the yaw only (not the raw quaternion) so the body
    // carries a clean, normalized yaw — it no longer feeds back into the (unparented) camera.
    _euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.three.rotation.set(0, _euler.y, 0);
  }

  dispose() {
    if (this.disposed) return;
    this.inputController.dispose(); // remove key/pointer-lock listeners
    super.dispose();               // CharacterEntity → free body/controller + Three
  }
}

/* The player's input source, read each frame by Player.update(). Two implementations sit behind this
   one interface (strategy pattern, like Interactable/PhysicsRegistrable): DesktopController (keyboard +
   PointerLockControls, desktop-controller.tsx) and MobileController (on-screen stick/swipe/jump,
   mobile-controller.tsx). Player holds either one as `inputController` and never branches on which.

   The isLocked/lock names are pointer-lock-flavoured for now; a neutral rename is a possible follow-up. */
export interface PlayerInput {
  // Input isn't suspended (e.g. by a focused dialog). Read by the look-at cursor.
  enabled: boolean;
  // "Captured" → the player should move this frame (desktop: pointer is locked; mobile: enabled).
  isLocked(): boolean;
  // Request capture (desktop: grab pointer lock; mobile: no-op — a touchscreen has no lock).
  lock(): void;
  // Per-frame look. Desktop: no-op (PointerLockControls rotates the camera on mousemove). Mobile:
  // apply the accumulated look-swipe to the camera.
  update(delta: number): void;
  // A jump was requested this frame (desktop: Space held; mobile: the jump button was tapped).
  wantsJump(): boolean;
  // Camera-relative move intent (un-normalized; the caller normalizes so the controller applies walkSpeed).
  direction(): THREE.Vector3;
  // Tear down listeners / DOM overlay.
  dispose(): void;
}
