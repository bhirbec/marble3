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

/**
 * True on a touchscreen, or with `?touch` in the page URL: a `Player` then gets on-screen
 * controls. Read once, when the module loads; false outside a browser.
 */
export const TOUCH_ENABLED =
  typeof window !== 'undefined' &&
  ((typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ||
    'ontouchstart' in window ||
    new URLSearchParams(location.search).has('touch'));

export interface PlayerOptions {
  /** The camera the player sees through. It need not be in the scene: `FPS.start(player)` adds it. */
  camera: THREE.PerspectiveCamera;
  /** Radius of the capsule body. Default 0.4. */
  radius?: number;
  /** Touch (`true`) or desktop (`false`) controls, instead of what `TOUCH_ENABLED` detected. */
  forceTouch?: boolean;
  /** Units per second. Default 6. */
  walkSpeed?: number;
  /** Where the body starts, as `PhysicEntityOptions.position`. Default: the origin. */
  position?: THREE.Vector3Like;
  /** The capsule's full height, feet to crown. Default 1.8; never less than twice `radius`. */
  height?: number;
  /** How far above the feet the camera rides. Default 2. */
  eyeHeight?: number;
  /** Take-off speed of a jump, in units per second. Default 6. */
  jumpSpeed?: number;
  /** The tallest ledge walked up without jumping, as `CharacterControllerOptions.stepHeight`. Default 0. */
  stepHeight?: number;
  /**
   * How far below the first ground it stood on the player may drop before it is put back there.
   * Default 30; a world whose own ground falls further, such as a hill or a small planet, needs more.
   */
  fallReset?: number;
  /** Seconds the desktop view takes to follow the mouse, as `DesktopController`'s. Default 0. */
  lookSmoothing?: number;
}

// Capsule cylinder segment of the default player (total height = this + 2 × radius). A capsule is
// the Bullet manual's recommended character shape: upright, and it doesn't catch on edges.
const CAPSULE_HEIGHT = 1.0;
const EYE_HEIGHT = 2.0;

// Respawn the player when it falls this many units below its captured spawn (i.e. walked off a
// finite platform). Relative to the spawn, not an absolute Y, so it's world-agnostic; generous so
// deep-but-legit terrain doesn't false-trigger.
const FALL_RESET_DROP = 30;
// Respawn a little above the captured spawn so the player drops back in cleanly (and is never
// re-embedded in the floor) rather than popping in exactly at ground level.
const RESPAWN_RISE = 2;

/**
 * The first-person player: a capsule that walks where its input points, with the camera riding
 * `eyeHeight` (2 units) above its feet. It picks its controls for the device: keyboard and mouse-look
 * (`DesktopController`) or an on-screen stick, swipe and jump button (`MobileController`).
 *
 * It moves only while its input is captured (on desktop, while the pointer is locked). If it
 * drops 30 units below the first ground it stood on, it is put back there.
 */
export class Player extends CharacterEntity {
  camera: THREE.PerspectiveCamera;
  /** The input read every frame. Suspend it with `suspendInput`. */
  inputController: PlayerInput;
  readonly inventory = new Inventory();
  // Camera eye height above the capsule *centre*. The camera is not parented to the body
  // (see constructor), so update() copies the body position onto it and adds this offset.
  private readonly eyeOffset: number;
  // Respawn point for fall-recovery: captured lazily as the first spot the player lands on
  // (undefined until then). See update().
  private spawn?: THREE.Vector3;
  private readonly fallReset: number;

  constructor(opts: PlayerOptions) {
    const radius = opts.radius ?? 0.4;
    const cylinder = opts.height === undefined ? CAPSULE_HEIGHT : Math.max(0, opts.height - 2 * radius);
    // Visual is a red wireframe capsule matching the collision shape (debug body — PhysicEntity
    // builds + adds the mesh). Shadows off. (TODO: drop the debug mesh.)
    super({
      shape: new bullet.btCapsuleShape(radius, cylinder),
      walkSpeed: opts.walkSpeed,
      jumpSpeed: opts.jumpSpeed,
      stepHeight: opts.stepHeight,
      position: opts.position,
      geometry: new THREE.CapsuleGeometry(radius, cylinder),
      material: new THREE.MeshBasicMaterial({ color: 0xff0000, wireframe: true }),
      castShadow: false,
      receiveShadow: false,
    });
    this.camera = opts.camera;
    // The capsule centre rests (cylinder/2 + radius) above the floor: the camera rides the rest of
    // the eye height above it.
    this.eyeOffset = (opts.eyeHeight ?? EYE_HEIGHT) - (cylinder / 2 + radius);
    this.fallReset = opts.fallReset ?? FALL_RESET_DROP;

    // Player controls: touchscreen → MobileController, otherwise the desktop DesktopController.
    this.inputController = (opts.forceTouch ?? TOUCH_ENABLED) ? new MobileController(this.camera) : new DesktopController(this.camera, { lookSmoothing: opts.lookSmoothing });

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
    this.aim = this.camera.getWorldDirection(this.aim ?? new THREE.Vector3());

    super.update(delta, engine);

    // Fall-recovery: remember the first spot we land on, then if we ever fall far below it (walked
    // off a finite platform), teleport back to it so we don't fall forever. No-op on worlds with an
    // infinite floor (they never fall). Runs before the camera-ride so the reset shows this frame.
    if (this.pose) {
      // A body simulated elsewhere is put back by whoever simulates it.
    } else if (!this.spawn) {
      if (this.controller.grounded) this.spawn = this.three.position.clone();
    } else if (this.three.position.y < this.spawn.y - this.fallReset) {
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

/**
 * A player's input source, read once a frame by `Player.update()`. `DesktopController` and
 * `MobileController` implement it; assign your own to `player.inputController` to drive the
 * player from anything else.
 */
export interface PlayerInput {
  /** False while input is suspended, behind a dialog for instance. */
  enabled: boolean;
  /** Whether the player may move this frame. Desktop: the pointer is locked. Touch: `enabled`. */
  isLocked(): boolean;
  /** Asks to capture input. Desktop: requests pointer lock, which needs a user gesture. Touch: nothing to do. */
  lock(): void;
  /** Applies this frame's look input to the camera. */
  update(delta: number): void;
  /** Whether a jump is asked for this frame. */
  wantsJump(): boolean;
  /** The direction to walk in, level with the ground. Any length: the player normalizes it. */
  direction(): THREE.Vector3;
  /** Removes listeners and on-screen controls. */
  dispose(): void;
}
