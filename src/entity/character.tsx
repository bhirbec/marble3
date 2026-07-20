import * as THREE from 'three';
import * as bullet from 'bullet-ts';

import type { FPS } from '../index';
import { PhysicEntity, type PhysicEntityOptions } from './physic';
import { CharacterController } from './character-controller';

const DISABLE_DEACTIVATION = 4;
const ZERO = new bullet.btVector3(0, 0, 0); // shared zero vector (angular factor / velocity reset)
const readTransform = new bullet.btTransform(); // scratch for reading interpolated motion-state transforms

// The shape defaults to a sphere (radius 0.5) but can be any convex shape (e.g. a
// btCapsuleShape, which feels more character-like). `mass` defaults to 1 (a dynamic
// character — see below); subclasses can raise it so they resist being pushed (e.g. NPCs).
// Visual options (geometry/material/shadows) are inherited so subclasses can let
// PhysicEntity build their mesh — or omit them and add their own (e.g. Bot's GLTF model).
export interface CharacterEntityOptions extends Omit<PhysicEntityOptions, 'shape'> {
  shape?: bullet.btCollisionShape; // collision shape; default sphere r=0.5
  walkSpeed?: number; // forwarded to the controller (default 6)
  jumpSpeed?: number; // forwarded to the controller (default 6)
}

/* A character: a DYNAMIC rigid body driven by a velocity-based CharacterController (Bullet
   User Manual §8's recommended approach — a dynamic body with angular factor 0). The solver
   does collision, wall-sliding, ground rest, and pushing other bodies; the controller only
   sets horizontal velocity each frame. Ray-pickable + solid like any rigid body. Subclasses
   (Player, Bot) feed `this.controller` a walk direction / jump; update() runs the controller
   and syncs the mesh. (Name kept for now; it's no longer kinematic.) */
export class CharacterEntity extends PhysicEntity {
  controller: CharacterController;

  constructor(opts: CharacterEntityOptions = {}) {
    const { shape = new bullet.btSphereShape(0.5), mass = 1, walkSpeed, jumpSpeed, ...visual } = opts;
    super({ ...visual, mass, shape }); // dynamic (mass > 0): PhysicEntity builds the body + inertia

    // Recommended character setup: can't tip over, never sleeps, and isn't slowed by
    // friction/damping (we drive velocity directly so the solver only handles collisions).
    this.body.setAngularFactor(ZERO);
    this.body.setFriction(0);
    this.body.setDamping(0, 0);
    this.body.setActivationState(DISABLE_DEACTIVATION);

    this.controller = new CharacterController(this.body, { walkSpeed, jumpSpeed });
  }

  // Walk speed lives on the controller; expose it on the entity for convenience.
  get walkSpeed(): number { return this.controller.walkSpeed; }
  set walkSpeed(v: number) { this.controller.walkSpeed = v; }

  // Delegates to PhysicEntity's getter; re-declared only because overriding the setter
  // below would otherwise shadow the inherited getter to undefined (JS accessor rule).
  get position(): THREE.Vector3 {
    return super.position;
  }

  // Spawn placement / teleport: write the transform, zero the velocity (so the dynamic
  // body doesn't keep its old momentum), sync the motion state, and re-activate.
  set position(position: THREE.Vector3) {
    super.position = position; // writes body world transform + mesh
    this.body.setLinearVelocity(ZERO);
    this.body.setAngularVelocity(ZERO);
    this.body.getMotionState().setWorldTransform(this.body.getWorldTransform());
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
};
