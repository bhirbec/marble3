import * as THREE from 'three';
import * as bullet from 'bullet-ts';

// Below this |vertical velocity| (post-step) the body is resting on something → grounded.
const GROUND_VY_EPS = 0.6;

export interface CharacterControllerOptions {
  walkSpeed?: number; // horizontal speed, units/sec (default 6)
  jumpSpeed?: number; // initial jump velocity, units/sec (default 6)
}

/* Dynamic-rigid-body character controller — Bullet's recommended approach (User Manual §8:
   "a player or NPC character can be constructed using a capsule/sphere; to avoid rotation
   set the angular factor to zero"). The body is a normal DYNAMIC rigid body with angular
   factor 0, so the solver does collision, wall-sliding, resting on the ground, and pushing
   other bodies for free. We just set the horizontal velocity each frame and keep the
   solver's vertical velocity (gravity / jump). */
export class CharacterController {
  grounded = false;
  walkSpeed: number;
  jumpSpeed: number;

  // Horizontal movement direction (unit-ish; magnitude is a 0..1 throttle), set each frame.
  private walkDir = new THREE.Vector3();
  // Reused native vector for setLinearVelocity.
  private scratchVel = new bullet.btVector3(0, 0, 0);

  constructor(private body: bullet.btRigidBody, opts: CharacterControllerOptions = {}) {
    this.walkSpeed = opts.walkSpeed ?? 6;
    this.jumpSpeed = opts.jumpSpeed ?? 6;
  }

  dispose() {
    bullet.destroy(this.scratchVel);
  }

  // Horizontal movement direction for this frame (y ignored). Pass a unit vector (or
  // shorter for a partial-speed throttle).
  setWalkDirection(dir: THREE.Vector3) {
    this.walkDir.set(dir.x, 0, dir.z);
  }

  jump() {
    if (!this.grounded) return;
    const v = this.body.getLinearVelocity();
    this.scratchVel.setValue(v.x(), this.jumpSpeed, v.z());
    this.body.setLinearVelocity(this.scratchVel);
    this.body.activate(true);
    this.grounded = false;
  }

  // Called each frame (after stepSimulation). Drive horizontal velocity from the walk
  // direction; keep the solver's vertical velocity (gravity/jump). The solver handles
  // walls, sliding, ground rest, and pushing other bodies.
  update() {
    const v = this.body.getLinearVelocity();
    const vy = v.y();
    this.grounded = Math.abs(vy) < GROUND_VY_EPS; // resting → grounded
    this.scratchVel.setValue(this.walkDir.x * this.walkSpeed, vy, this.walkDir.z * this.walkSpeed);
    this.body.setLinearVelocity(this.scratchVel);
    this.body.activate(true);
  }
}
