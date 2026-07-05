import * as THREE from 'three';
import * as bullet from 'bullet-ts';

import { CharacterEntity } from '../entity';
import { Inventory } from '../inventory';
import { DesktopController } from './desktop-controller';
import { MobileController } from './mobile-controller';
import type { FPS } from '../index';

const ZERO = new THREE.Vector3();

// Pick the mobile controller on touchscreens (or when forced via `?touch`, for testing on desktop);
// otherwise the desktop controller. Desktop keeps WASD + mouse-look untouched.
export const TOUCH_ENABLED =
  (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ||
  'ontouchstart' in window ||
  new URLSearchParams(location.search).has('touch');

export interface PlayerOptions {
  camera: THREE.PerspectiveCamera;
  radius?: number;    // capsule radius (default 0.4)
  walkSpeed?: number; // units/second (default 6)
}

// Capsule cylinder segment (total height ≈ HEIGHT + 2*radius). A capsule is the Bullet
// manual's recommended character shape — more upright/human than a sphere and it doesn't
// catch on edges. Y-axis aligned; angularFactor 0 keeps it upright.
const CAPSULE_HEIGHT = 1.0;

export class Player extends CharacterEntity {
  camera: THREE.PerspectiveCamera;
  inputController: PlayerInput;
  readonly inventory = new Inventory();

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
    this.camera.position.y = 2.0 - (CAPSULE_HEIGHT / 2 + radius);

    // Player controls: touchscreen → MobileController, otherwise the desktop DesktopController.
    this.inputController = TOUCH_ENABLED ? new MobileController(this.camera) : new DesktopController(this.camera);
    this.three.add(this.camera);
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

    // Body yaw follows the camera yaw.
    const quat = this.camera.quaternion;
    this.three.quaternion.set(0, quat.y, 0, quat.w);
  }

  dispose() {
    if (this.disposed) return;
    this.inputController.dispose(); // remove key/pointer-lock listeners
    super.dispose();               // CharacterEntity → free body/controller + Three
  }
};

/* The player's input source, read each frame by Player.update(). Two implementations sit behind this
   one interface (strategy pattern, like Interactable/PhysicsRegistrable): DesktopController (keyboard +
   PointerLockControls, desktop-controller.tsx) and MobileController (on-screen stick/swipe/jump,
   mobile-controller.tsx). Player holds either one as `inputController` and never branches on which.

   The isLocked/lock names are pointer-lock-flavoured for now; a neutral rename is a possible follow-up. */
export interface PlayerInput {
  // Input isn't suspended (e.g. by a focused dialog). Read by the look-at cursor + the /home __home hook.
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
