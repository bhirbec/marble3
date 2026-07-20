import * as THREE from 'three';
import * as bullet from 'bullet-ts';

import { GRAVITY, computeClosestCollision } from '../physics';

// --- Tunables -------------------------------------------------------------------------------------

// A ground surface counts as "walkable" only if its up-normal is at least this (cos 37°). Anything
// steeper — a wall, the temple's battered stone, a tapered obelisk base — isn't walkable, so the
// character gets gravity and slides back down instead of walking/climbing up it. Deliberately
// tighter than a typical 45° so you can't even jump-hop up the shallower obelisk bases.
const WALKABLE_NORMAL_Y = 0.8;
// The character is "grounded" when the down-probe finds ground within (feet + this). Doubles as the
// tolerance that keeps it stuck to the floor across small dips / when stepping down.
const GROUNDED_TOLERANCE = 0.35;
// A down-probe hit only counts as ground if its normal points up at least this much; flatter than
// this is a wall/ceiling the vertical ray grazed, not a floor.
const MIN_GROUND_NORMAL_Y = 0.1;
// Extra ray length below the grounded threshold, so the probe still reports ground a touch further
// down (its distance drives grounding; the ray just has to reach it).
const PROBE_MARGIN = 0.1;
// Terminal fall speed (units/s) and the largest dt we integrate gravity over (so a frame hitch
// can't fling the character across the map).
const MAX_FALL_SPEED = 55;
const MAX_STEP = 0.05;

export interface CharacterControllerOptions {
  walkSpeed?: number; // horizontal speed, units/sec (default 6)
  jumpSpeed?: number; // initial jump velocity, units/sec (default 6)
}

/* Character controller for a dynamic rigid body (Bullet User Manual §8: a capsule/sphere with
   angular factor 0 so it can't tip over). The solver still does the collision, wall-sliding and
   pushing of other bodies — but we drive the body every frame by setting its FULL velocity, and we
   never trust the solver's own vertical velocity. Each update():

     - a short raycast straight down finds the ground below us: how far, and how steep (its normal);
     - horizontal input is projected onto walkable ground, so we walk parallel to slopes;
     - vertical velocity is entirely ours — hug the floor when grounded, integrate gravity when
       airborne, take off on jump.

   Owning the vertical axis is what stops climbing. The solver will happily shove a frictionless
   capsule up a steep or leaning face; because we overwrite vertical velocity from the ground probe
   rather than reading it back from the solver, that shove is simply discarded. Ground steeper than
   the slope limit isn't "walkable", so there we fall through to the gravity branch and slide down.

   (Bullet's world gravity is left enabled on the body; since we re-assert our own velocity every
   frame it only nudges the within-step trajectory, and `verticalSpeed` stays the source of truth.) */
export class CharacterController {
  grounded = false;
  walkSpeed: number;
  jumpSpeed: number;

  // Horizontal movement direction (unit-ish; magnitude is a 0..1 throttle), set each frame.
  private walkDir = new THREE.Vector3();
  // Our authoritative vertical velocity (gravity / jump / ground-hug).
  private verticalSpeed = 0;
  // A jump was requested since the last update(); consumed there, honoured only when grounded.
  private jumpRequested = false;
  // Distance from the body centre down to its "feet" (the bottom of the collision shape).
  private readonly feetOffset: number;

  // Reused native velocity vector + THREE scratch for the ground-ray endpoints (no per-frame allocs).
  private scratchVel = new bullet.btVector3(0, 0, 0);
  private probeFrom = new THREE.Vector3();
  private probeTo = new THREE.Vector3();

  constructor(private body: bullet.btRigidBody, opts: CharacterControllerOptions = {}) {
    this.walkSpeed = opts.walkSpeed ?? 6;
    this.jumpSpeed = opts.jumpSpeed ?? 6;
    this.feetOffset = this.computeFeetOffset();
  }

  dispose() {
    bullet.destroy(this.scratchVel);
  }

  // Horizontal movement direction for this frame (y ignored). Pass a unit vector (or a shorter one
  // for a partial-speed throttle).
  setWalkDirection(dir: THREE.Vector3) {
    this.walkDir.set(dir.x, 0, dir.z);
  }

  // Request a jump; honoured on the next update() only if grounded on walkable ground.
  jump() {
    this.jumpRequested = true;
  }

  // Clear the accumulated fall speed (e.g. after a respawn teleport, so the body doesn't keep the
  // terminal velocity it built up while falling). The body's own linear velocity is zeroed
  // separately by the CharacterEntity position setter.
  reset() {
    this.verticalSpeed = 0;
  }

  // Drive the body for this frame. Call after stepSimulation. `world` powers the ground probe and
  // `dt` (seconds) integrates gravity; without a world we fall back to a plain horizontal drive.
  update(world?: bullet.btDiscreteDynamicsWorld, dt: number = 1 / 60) {
    const hx = this.walkDir.x * this.walkSpeed;
    const hz = this.walkDir.z * this.walkSpeed;

    if (!world) { // no world to probe: drive horizontally, leave the solver's vertical velocity alone
      const v = this.body.getLinearVelocity();
      this.setVelocity(hx, v.y(), hz);
      return;
    }

    // The walkable ground under us, or null when airborne / on too-steep ground / still rising.
    const ground = this.walkableGround(world);
    const step = Math.min(dt, MAX_STEP);

    if (this.jumpRequested && ground) {
      // Take off. Clearing verticalSpeed's sign to positive also un-grounds us next frame (see
      // walkableGround), so we don't immediately re-stick and cancel the jump.
      this.jumpRequested = false;
      this.verticalSpeed = this.jumpSpeed;
      this.grounded = false;
      this.setVelocity(hx, this.verticalSpeed, hz);
      return;
    }
    this.jumpRequested = false; // a jump not honoured this frame is dropped, never queued

    if (ground) {
      // Walk parallel to the ground: strip the component of the horizontal velocity heading into
      // the slope so we follow it up/down (never dig in or launch off the lip).
      const n = ground.normal;
      const into = hx * n.x + hz * n.z; // input has no y component
      const vx = hx - into * n.x;
      const vz = hz - into * n.z;
      // Follow the slope vertically, then close any remaining gap to the ground so we stay stuck to
      // it (important when stepping/walking down). `gap/step` never fights an uphill slope-follow,
      // because on the way up the feet already sit on the surface (gap ≈ 0).
      const gap = ground.distance - this.feetOffset;
      const hug = gap > 0 ? gap / step : 0;
      this.verticalSpeed = 0;
      this.grounded = true;
      this.setVelocity(vx, -into * n.y - hug, vz);
      return;
    }

    // Airborne, or standing on too-steep ground: gravity only. With no slope-follow a steep face
    // can't lift us — we slide/fall down it.
    this.verticalSpeed = Math.max(this.verticalSpeed - GRAVITY * step, -MAX_FALL_SPEED);
    this.grounded = false;
    this.setVelocity(hx, this.verticalSpeed, hz);
  }

  // The walkable ground the character is standing on this frame, or null. Null covers three cases
  // that all mean "no support to walk on": nothing below, ground too steep to stand on, or we're
  // still moving up (the frame after a jump — sticking then would cancel our own take-off).
  private walkableGround(world: bullet.btDiscreteDynamicsWorld): { normal: THREE.Vector3; distance: number } | null {
    if (this.verticalSpeed > 0) return null;
    const hit = this.probeGround(world);
    if (!hit) return null;
    if (hit.distance > this.feetOffset + GROUNDED_TOLERANCE) return null; // ground too far below
    if (hit.normal.y < WALKABLE_NORMAL_Y) return null;                    // too steep to stand on
    return hit;
  }

  // Raycast straight down from the body centre for the ground. Starting inside the capsule is fine:
  // Bullet doesn't report the shape a ray originates within, so we get the floor, not ourselves.
  // Returns the nearest upward-facing hit (a floor, not a wall/ceiling) or null.
  private probeGround(world: bullet.btDiscreteDynamicsWorld): { normal: THREE.Vector3; distance: number } | null {
    const o = this.body.getWorldTransform().getOrigin();
    const reach = this.feetOffset + GROUNDED_TOLERANCE + PROBE_MARGIN;
    this.probeFrom.set(o.x(), o.y(), o.z());
    this.probeTo.set(o.x(), o.y() - reach, o.z());
    const hit = computeClosestCollision(world, this.probeFrom, this.probeTo);
    if (!hit || hit.normal.y < MIN_GROUND_NORMAL_Y) return null;
    return { normal: hit.normal, distance: hit.distance };
  }

  private setVelocity(x: number, y: number, z: number) {
    this.scratchVel.setValue(x, y, z);
    this.body.setLinearVelocity(this.scratchVel);
    this.body.activate(true);
  }

  // Centre-to-feet distance = half the body's AABB height. The shape is centred on the body origin
  // and can't rotate (angular factor 0), so half the AABB height is exactly the drop to the feet
  // (collision margin included). Position-independent, so it's safe to read once at construction.
  private computeFeetOffset(): number {
    const min = new bullet.btVector3(0, 0, 0);
    const max = new bullet.btVector3(0, 0, 0);
    this.body.getAabb(min, max);
    const offset = (max.y() - min.y()) / 2;
    bullet.destroy(min);
    bullet.destroy(max);
    return offset;
  }
}
