import * as THREE from 'three';
import * as bullet from '../bullet';

import type { FPS } from '../index';
import { PhysicEntity, type PhysicEntityOptions } from './physic';
import { CharacterController } from './character-controller';

const DISABLE_DEACTIVATION = 4;
const ZERO = new bullet.btVector3(0, 0, 0); // shared zero vector (angular factor / velocity reset)
const readTransform = new bullet.btTransform(); // scratch for reading interpolated motion-state transforms

/** `mass` (default 1) and the visual options are those of `PhysicEntityOptions`. */
export interface CharacterEntityOptions extends Omit<PhysicEntityOptions, 'shape'> {
  /** Any convex shape. Default: a sphere of radius 0.5. */
  shape?: bullet.btCollisionShape;
  /** Units per second. Default 6. */
  walkSpeed?: number;
  /** Take-off speed of a jump, in units per second. Default 6. */
  jumpSpeed?: number;
  /** The tallest ledge it walks up without jumping. Default 0. */
  stepHeight?: number;
}

/**
 * A body that walks: a dynamic rigid body that cannot tip over, moved by a `CharacterController`.
 * Give `controller` a walk direction and jumps, as `Player` does from input; physics handles
 * collisions, sliding along walls and pushing other bodies. Raise `mass` to make it harder to push.
 */
export class CharacterEntity extends PhysicEntity {
  /** Takes the walk direction and jumps, and reports `grounded`. */
  controller: CharacterController;

  constructor(opts: CharacterEntityOptions = {}) {
    const { shape = new bullet.btSphereShape(0.5), mass = 1, walkSpeed, jumpSpeed, stepHeight, ...visual } = opts;
    super({ ...visual, mass, shape }); // dynamic (mass > 0): PhysicEntity builds the body + inertia

    // Recommended character setup: can't tip over, never sleeps, and isn't slowed by
    // friction/damping (we drive velocity directly so the solver only handles collisions).
    this.body.setAngularFactor(ZERO);
    this.body.setFriction(0);
    this.body.setDamping(0, 0);
    this.body.setActivationState(DISABLE_DEACTIVATION);

    this.controller = new CharacterController(this.body, { walkSpeed, jumpSpeed, stepHeight });
  }

  /** The controller's walk speed, in units per second. */
  get walkSpeed(): number { return this.controller.walkSpeed; }
  set walkSpeed(v: number) { this.controller.walkSpeed = v; }

  /**
   * Where the body is. Setting it teleports the character and clears the body's velocity; after
   * a fall, also call `controller.reset()`, which holds the fall speed.
   */
  get position(): THREE.Vector3 {
    // Re-declared because overriding only the setter would hide the inherited getter.
    return super.position;
  }

  set position(position: THREE.Vector3) {
    super.position = position; // writes body, motion state and mesh
    this.body.setLinearVelocity(ZERO);
    this.body.setAngularVelocity(ZERO);
    this.body.activate(true);
  }

  update(delta: number = 0, engine?: FPS): void {
    this.controller.update(engine?.world, delta); // drive velocity from walk direction + ground probe
    // Sync the mesh from the body's MotionState: Bullet writes the *interpolated* graphics
    // transform there each step, so rendering stays smooth when the frame rate differs from
    // the fixed 60 Hz sim (vs the last-tick body transform from getWorldTransform).
    this.body.getMotionState().getWorldTransform(readTransform);
    const o = readTransform.getOrigin();
    this.three.position.set(o.x(), o.y(), o.z());
  }

  dispose() {
    if (this.disposed) return;
    this.controller.dispose(); // frees the controller's native scratch vector
    super.dispose();           // frees the body/motionState/shape + Three
  }
}
