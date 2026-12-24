import * as THREE from 'three';
import * as bullet from '../bullet';

import { GRAVITY, computeClosestCollision } from '../physics/world';

// --- Tunables -------------------------------------------------------------------------------------

// A ground surface counts as "walkable" only if its up-normal is at least this (cos 37°). Anything
// steeper — a wall, a steep rock face, a tapered pillar base — isn't walkable, so the
// character gets gravity and slides back down instead of walking/climbing up it. Deliberately
// tighter than a typical 45° so you can't even jump-hop up shallower tapered bases.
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
// Rising onto a step is capped at this many times the walk speed, so a ledge is a quick lift, not a pop.
const STEP_CLIMB = 1.5;
// Edge probes go down this far out from the centre, as a share of the half-width: inside the margin.
const EDGE_INSET = 0.8;
// How far beyond the body's side the probe ahead goes down.
const STEP_LOOKAHEAD = 0.3;
const EDGE_PROBES: [number, number][] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];

export interface CharacterControllerOptions {
  /** Units per second. Default 6. */
  walkSpeed?: number;
  /** Take-off speed of a jump, in units per second. Default 6. */
  jumpSpeed?: number;
  /**
   * The tallest ledge it walks up without jumping, in units. Default 0: every ledge needs a jump.
   * Above 0 the ground is probed under the edge of the body as well as its centre.
   */
  stepHeight?: number;
}

/* Why the vertical velocity is ours and never read back from the solver: the solver will happily
   shove a frictionless capsule up a steep or leaning face, and overwriting the vertical velocity
   from the ground probe every frame discards that shove. Bullet's gravity stays enabled on the
   body, but only nudges the trajectory within a step; `verticalSpeed` is the source of truth. */
/**
 * Moves a character's body by setting its velocity every frame: along the walk direction on
 * ground it can stand on, following slopes, and under gravity otherwise. Ground steeper than
 * about 37° is not walkable: the character slides down it and cannot jump from it.
 *
 * The body must not rotate (`CharacterEntity` sets its angular factor to 0): the feet are taken
 * to be straight below its centre.
 */
export class CharacterController {
  /** Whether the last `update()` found walkable ground underfoot. */
  grounded = false;
  /** Units per second. */
  walkSpeed: number;
  /** Take-off speed of a jump, in units per second. */
  jumpSpeed: number;
  /** The tallest ledge it walks up without jumping, in units. */
  stepHeight: number;

  // Horizontal movement direction (unit-ish; magnitude is a 0..1 throttle), set each frame.
  private walkDir = new THREE.Vector3();
  // Our authoritative vertical velocity (gravity / jump / ground-hug).
  private verticalSpeed = 0;
  // A jump was requested since the last update(); consumed there, honoured only when grounded.
  private jumpRequested = false;
  // Distance from the body centre down to its "feet" (the bottom of the collision shape).
  private readonly feetOffset: number;
  // Half the body's width: where the edge probes go down when stepHeight is above 0.
  private readonly halfWidth: number;

  // Reused native velocity vector + THREE scratch for the ground-ray endpoints (no per-frame allocs).
  private scratchVel = new bullet.btVector3(0, 0, 0);
  private probeFrom = new THREE.Vector3();
  private probeTo = new THREE.Vector3();

  constructor(private body: bullet.btRigidBody, opts: CharacterControllerOptions = {}) {
    this.walkSpeed = opts.walkSpeed ?? 6;
    this.jumpSpeed = opts.jumpSpeed ?? 6;
    this.stepHeight = opts.stepHeight ?? 0;
    [this.halfWidth, this.feetOffset] = this.computeHalfExtents();
  }

  dispose() {
    bullet.destroy(this.scratchVel);
  }

  /**
   * Sets the direction to walk in until told otherwise; `y` is ignored. A unit vector walks at
   * `walkSpeed`, a shorter one proportionally slower.
   */
  setWalkDirection(dir: THREE.Vector3) {
    this.walkDir.set(dir.x, 0, dir.z);
  }

  /** Jumps on the next `update()` if grounded then; otherwise the request is dropped, not queued. */
  jump() {
    this.jumpRequested = true;
  }

  /**
   * What it was last told, for a simulation that is not this page's: the walk direction, and
   * whether a jump was asked for since the last call, which this forgets.
   */
  takeIntent(): { x: number; z: number; jump: boolean } {
    const jump = this.jumpRequested;
    this.jumpRequested = false;
    return { x: this.walkDir.x, z: this.walkDir.z, jump };
  }

  /** Forgets the fall speed built up so far. Call it when teleporting a character that was falling. */
  reset() {
    this.verticalSpeed = 0;
  }

  /**
   * Sets the body's velocity for this frame; `CharacterEntity.update()` calls it after each
   * physics step. Without a `world` there is no ground to find, and only the horizontal velocity
   * is driven.
   */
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
      // A negative gap is a ledge under the body's edge, no taller than stepHeight: rise onto it.
      const gap = ground.distance - this.feetOffset;
      const climb = this.stepHeight > 0 ? Math.max(gap / step, -STEP_CLIMB * Math.max(this.walkSpeed, 1)) : 0;
      const hug = gap > 0 ? gap / step : climb;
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
  // With a stepHeight, more rays go down: four under the edge of the body, so a wide body stands
  // across a small hole, and one just ahead of it while it walks, so a ledge lifts the body before
  // its face stops it. The highest ground no more than stepHeight above the feet wins.
  private probeGround(world: bullet.btDiscreteDynamicsWorld): { normal: THREE.Vector3; distance: number } | null {
    const o = this.body.getWorldTransform().getOrigin();
    const stepping = this.stepHeight > 0;
    // A step taller than the centre is above it: the rays then start over the step's top. Distances
    // stay measured from the centre.
    const lift = stepping ? Math.max(0, this.stepHeight + PROBE_MARGIN - this.feetOffset) : 0;
    const reach = this.feetOffset + GROUNDED_TOLERANCE + PROBE_MARGIN + lift;
    const inset = this.halfWidth * EDGE_INSET;
    const walking = stepping && this.walkDir.lengthSq() > 1e-6;
    const ahead = walking ? (this.halfWidth + STEP_LOOKAHEAD) / this.walkDir.length() : 0;
    let best: { normal: THREE.Vector3; distance: number } | null = null;
    for (let i = 0; i < (stepping ? EDGE_PROBES.length + (walking ? 1 : 0) : 1); i++) {
      const [dx, dz] = i < EDGE_PROBES.length ? [EDGE_PROBES[i][0] * inset, EDGE_PROBES[i][1] * inset] : [this.walkDir.x * ahead, this.walkDir.z * ahead];
      this.probeFrom.set(o.x() + dx, o.y() + lift, o.z() + dz);
      this.probeTo.set(this.probeFrom.x, this.probeFrom.y - reach, this.probeFrom.z);
      const hit = computeClosestCollision(world, this.probeFrom, this.probeTo);
      if (!hit || hit.normal.y < MIN_GROUND_NORMAL_Y) continue;
      const distance = hit.distance - lift;
      if (stepping && this.feetOffset - distance > this.stepHeight + PROBE_MARGIN) continue; // a wall, not a step
      if (!best || distance < best.distance) best = { normal: hit.normal, distance };
    }
    return best;
  }

  private setVelocity(x: number, y: number, z: number) {
    this.scratchVel.setValue(x, y, z);
    this.body.setLinearVelocity(this.scratchVel);
    this.body.activate(true);
  }

  // Centre-to-feet distance = half the body's AABB height. The shape is centred on the body origin
  // and can't rotate (angular factor 0), so half the AABB height is exactly the drop to the feet
  // (collision margin included). Position-independent, so it's safe to read once at construction.
  private computeHalfExtents(): [number, number] {
    const min = new bullet.btVector3(0, 0, 0);
    const max = new bullet.btVector3(0, 0, 0);
    this.body.getAabb(min, max);
    const extents: [number, number] = [(max.x() - min.x()) / 2, (max.y() - min.y()) / 2];
    bullet.destroy(min);
    bullet.destroy(max);
    return extents;
  }
}
