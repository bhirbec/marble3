import * as THREE from 'three';
import * as bullet from 'bullet-ts';

import { GRAVITY, computeClosestCollision } from '../physics';

// Slope limit: a ground surface is "walkable" only if its up-normal is at least this (cos 37°). On
// anything steeper — the temple's battered walls, a tapered obelisk's sloped stone base — the
// character slides down under gravity instead of walking/climbing up. Deliberately tighter than a
// typical 45° so you can't even jump-hop up the shallower obelisk bases.
const WALKABLE_NORMAL_Y = 0.8;
// Grounded if the down-probe finds ground within (feet + this). Also the coyote-ish tolerance that
// keeps the character stuck to the floor over small dips / when descending shallow steps.
const GROUNDED_TOLERANCE = 0.35;
// Downward bias applied while grounded so the capsule hugs the floor (closes the tolerance gap and
// keeps contact when walking down slopes) — the solver stops it at the surface, so it never sinks.
const GROUND_STICK_SPEED = 3;
// Terminal fall speed (units/s).
const MAX_FALL_SPEED = 55;
// Clamp the per-frame dt used for gravity integration so a frame hitch can't fling the character.
const MAX_STEP = 0.05;

export interface CharacterControllerOptions {
  walkSpeed?: number; // horizontal speed, units/sec (default 6)
  jumpSpeed?: number; // initial jump velocity, units/sec (default 6)
}

/* Dynamic-rigid-body character controller — Bullet's recommended shape (User Manual §8: a
   capsule/sphere with angular factor 0 so it can't tip over). The solver still does collision,
   wall-sliding and pushing other bodies; but we drive the body kinematically-in-spirit by setting
   its full velocity every frame and never trusting the solver's own vertical velocity:

     - a short raycast straight down finds the ground and its normal (grounded? how steep?);
     - horizontal input is projected onto walkable ground so we walk parallel to slopes;
     - vertical velocity is ours: hug the floor when grounded, integrate gravity when airborne,
       take off on jump.

   That last point is what keeps characters from climbing: the solver can shove a frictionless
   capsule up a steep/leaning face, but since we overwrite the vertical velocity from the ground
   probe (not from the solver), that shove is discarded. Too-steep ground (> the slope limit) isn't
   "walkable", so the character gets gravity and slides back down instead of ascending. */
export class CharacterController {
  grounded = false;
  walkSpeed: number;
  jumpSpeed: number;

  // Horizontal movement direction (unit-ish; magnitude is a 0..1 throttle), set each frame.
  private walkDir = new THREE.Vector3();
  // Our authoritative vertical velocity (gravity/jump/hug). The body's own gravity is disabled
  // (CharacterEntity) so this is the single source of truth for vertical motion.
  private verticalSpeed = 0;
  // A jump was requested since the last update(); consumed there (honoured only when grounded).
  private jumpRequested = false;
  // Distance from the body centre to the bottom of its collision shape (its "feet"), for the probe.
  private readonly feetOffset: number;

  // Reused native vector for setLinearVelocity + THREE scratch for the ground raycast endpoints.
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

  // Horizontal movement direction for this frame (y ignored). Pass a unit vector (or
  // shorter for a partial-speed throttle).
  setWalkDirection(dir: THREE.Vector3) {
    this.walkDir.set(dir.x, 0, dir.z);
  }

  // Request a jump; honoured on the next update() only if grounded on walkable ground.
  jump() {
    this.jumpRequested = true;
  }

  // Called each frame (after stepSimulation). `world` powers the ground probe; `dt` (seconds)
  // integrates gravity. Without a world it falls back to a plain velocity drive (no probe).
  update(world?: bullet.btDiscreteDynamicsWorld, dt: number = 1 / 60) {
    const hx = this.walkDir.x * this.walkSpeed;
    const hz = this.walkDir.z * this.walkSpeed;

    if (!world) { // no physics world to probe — just drive horizontally, keep solver vertical
      const v = this.body.getLinearVelocity();
      this.scratchVel.setValue(hx, v.y(), hz);
      this.body.setLinearVelocity(this.scratchVel);
      this.body.activate(true);
      return;
    }

    const ground = this.probeGround(world); // { normal, distance } or null
    // Don't re-ground while still moving up (e.g. the frame after a jump, when we haven't cleared
    // the floor yet) — otherwise we'd immediately cancel our own take-off velocity.
    const grounded = !!ground
      && ground.distance <= this.feetOffset + GROUNDED_TOLERANCE
      && this.verticalSpeed <= 0.01;
    const n = ground?.normal;
    const onWalkable = grounded && !!n && n.y >= WALKABLE_NORMAL_Y;

    const step = Math.min(dt, MAX_STEP);
    let vx = hx;
    let vz = hz;
    let vy: number;

    if (this.jumpRequested && onWalkable) {
      this.jumpRequested = false;
      this.verticalSpeed = this.jumpSpeed; // take off
      vy = this.verticalSpeed;
      this.grounded = false;
    } else if (onWalkable) {
      this.jumpRequested = false; // can't jump this frame; don't let it queue up
      // Walk parallel to the ground: remove the component of the horizontal velocity that points
      // into the slope, so we follow it up/down instead of digging in or launching off.
      const dot = hx * n!.x + hz * n!.z; // (input has no y component)
      vx = hx - dot * n!.x;
      vz = hz - dot * n!.z;
      vy = -dot * n!.y - GROUND_STICK_SPEED; // slope-follow + hug the floor
      this.verticalSpeed = 0;
      this.grounded = true;
    } else {
      // Airborne, or standing on too-steep ground: gravity only. No slope-follow, so a steep face
      // can never lift us — we just slide/fall down it.
      this.jumpRequested = false;
      this.verticalSpeed = Math.max(this.verticalSpeed - GRAVITY * step, -MAX_FALL_SPEED);
      vy = this.verticalSpeed;
      this.grounded = false;
    }

    this.scratchVel.setValue(vx, vy, vz);
    this.body.setLinearVelocity(this.scratchVel);
    this.body.activate(true);
  }

  // Cast a ray straight down from the body centre. Starting inside the capsule is fine — Bullet
  // doesn't report the shape the ray originates inside, so this returns the ground below, not self.
  // Returns the nearest upward-facing hit (normal.y > 0) or null.
  private probeGround(world: bullet.btDiscreteDynamicsWorld): { normal: THREE.Vector3; distance: number } | null {
    const o = this.body.getWorldTransform().getOrigin();
    const reach = this.feetOffset + GROUNDED_TOLERANCE + 0.1;
    this.probeFrom.set(o.x(), o.y(), o.z());
    this.probeTo.set(o.x(), o.y() - reach, o.z());
    const hit = computeClosestCollision(world, this.probeFrom, this.probeTo);
    if (!hit || hit.normal.y <= 0.1) return null; // no hit, or a wall/ceiling (not ground)
    return { normal: hit.normal, distance: hit.distance };
  }

  // Centre-to-feet distance = half the body's AABB height (the capsule/sphere is centred on the
  // body origin, incl. collision margin). Position-independent, so it's fine to read at construction.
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
