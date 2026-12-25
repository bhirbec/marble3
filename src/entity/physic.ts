import * as THREE from 'three';
import * as bullet from '../bullet';

import type { FPS } from '../index';
// For its side effect too: physics.ts gives shapes their entity id methods.
import '../physics';
import type { EntityShape } from '../physics';
import { GraphicEntity } from './graphic';
import { BatchInstance, type InstancedBatch } from './instanced';

export type { EntityShape };

// Reused native scratches for construction + placement. Bullet copies what it reads (setOrigin,
// btDefaultMotionState, the rbInfo inertia) and never holds these, so one shared set is safe — and
// avoids leaking a btTransform/btVector3 per spawn and a btVector3 per `position` set (Bullet objects
// are not GC'd; a `new bullet.X` never freed stays in the WASM heap for the page's lifetime).
const scratchTransform = new bullet.btTransform();
const scratchInertia = new bullet.btVector3(0, 0, 0);
const scratchVec = new bullet.btVector3(0, 0, 0);
const scratchQuat = new bullet.btQuaternion(0, 0, 0, 1);

export interface PhysicEntityOptions {
  /** Above 0 the body is dynamic; at 0 it is static and never moves. Default 1. */
  mass?: number;
  /** The collision shape. The entity owns it from here on and destroys it on dispose. */
  shape: bullet.btCollisionShape;
  /** Geometry of a mesh for the entity to build. Leave it out to add your own visuals to `three`. */
  geometry?: THREE.BufferGeometry;
  /** Default: a randomly coloured wireframe, as a placeholder. */
  material?: THREE.Material;
  /** Default true. */
  castShadow?: boolean;
  /** Default true. */
  receiveShadow?: boolean;
  /**
   * Draws the body as an instance of this batch instead of a mesh of its own. `geometry`,
   * `material`, `castShadow` and `receiveShadow` must then be left out: they are the batch's.
   */
  batch?: InstancedBatch;
  /** With `batch`: the instance's scale against the batch's geometry. Default 1, 1, 1. */
  instanceScale?: THREE.Vector3Like;
  /**
   * Where the body starts. Default: the origin. Give it here, or set `position` before `FPS.add()`:
   * a body added at the origin and moved afterwards overlaps every other one added there, and
   * Bullet builds a broadphase pair for each, which grows with the square of the count.
   */
  position?: THREE.Vector3Like;
  /** How the body starts turned. Default: unrotated. */
  quaternion?: THREE.QuaternionLike;
  /**
   * The moments of inertia about the body's own axes, for a body placed at its centre of mass
   * turned to its principal axes. Default: Bullet's estimate from the shape, which treats it as
   * its bounding box.
   */
  inertia?: THREE.Vector3Like;
  /** The shape's collision margin. Default 0.05. */
  margin?: number;
  /** Default 0.8 for a dynamic body, Bullet's 0.5 for a static one. */
  friction?: number;
  /** Linear and angular damping. Default 0.05 and 0.2 for a dynamic body, none for a static one. */
  damping?: [number, number];
  /** Whether Bullet may put the body to sleep once it rests. Default true. */
  sleeps?: boolean;
}

const DISABLE_DEACTIVATION = 4;

// The children `compoundShape` gave a compound, as the wrappers they were made as: one read back
// from the compound is typed btCollisionShape, whose destructor Bullet TS cannot call. A compound
// built elsewhere, as `StaticMesh`'s with its shared children, frees its own.
const ownedChildren = new WeakMap<bullet.btCollisionShape, bullet.btCollisionShape[]>();

/** A child of a `compoundShape`, placed in the compound's frame. */
export type CompoundChild = {
  shape: bullet.btCollisionShape;
  position?: THREE.Vector3Like;
  quaternion?: THREE.QuaternionLike;
};

/**
 * One shape made of several, each where `position` and `quaternion` put it, for a body that is no
 * single convex piece. The entity given it owns the children too and destroys them with it.
 */
export const compoundShape = (children: CompoundChild[]): bullet.btCompoundShape => {
  const compound = new bullet.btCompoundShape();
  const transform = new bullet.btTransform();
  const v = new bullet.btVector3(0, 0, 0);
  const q = new bullet.btQuaternion(0, 0, 0, 1);
  for (const { shape, position, quaternion } of children) {
    transform.setIdentity();
    if (position) transform.setOrigin((v.setValue(position.x, position.y, position.z), v));
    if (quaternion) transform.setRotation((q.setValue(quaternion.x, quaternion.y, quaternion.z, quaternion.w), q));
    compound.addChildShape(transform, shape);
  }
  ownedChildren.set(compound, children.map((c) => c.shape));
  bullet.destroy(transform);
  bullet.destroy(v);
  bullet.destroy(q);
  return compound;
};

// A random wireframe material — the placeholder used when a mesh has no material.
const createDefaultMaterial = () =>
  new THREE.MeshBasicMaterial({ color: Math.random() * 0xffffff, wireframe: true });

/** Implemented by entities that own physics bodies: `FPS.add()` and `FPS.remove()` call these. */
export interface PhysicsRegistrable {
  registerPhysics(world: bullet.btDiscreteDynamicsWorld): void;
  unregisterPhysics(world: bullet.btDiscreteDynamicsWorld): void;
}

/**
 * An entity with one rigid body: give it a collision shape and, optionally, a geometry to draw.
 * Place it with `position`. A dynamic body's mesh follows the simulation every frame; a static
 * one stays where it was put. `Box`, `Sphere`, `Grid` and `StaticMesh` are ready-made ones.
 */
export class PhysicEntity extends GraphicEntity implements PhysicsRegistrable {
  body: bullet.btRigidBody;
  shape: bullet.btCollisionShape;
  mass: number;
  // The visual mesh, set when a `geometry` was supplied, so a subclass can restyle it.
  protected mesh?: THREE.Mesh;
  /**
   * The batch instance that draws the body, when it was built with `batch`. `three.visible`
   * shows and hides it; it is removed with the entity.
   */
  readonly instance?: BatchInstance;

  constructor({
    mass = 1,
    shape,
    geometry,
    material,
    castShadow,
    receiveShadow,
    position,
    quaternion,
    batch,
    instanceScale,
    inertia,
    margin = 0.05,
    friction,
    damping,
    sleeps = true,
  }: PhysicEntityOptions) {
    super();
    if (batch && (geometry || material || castShadow !== undefined || receiveShadow !== undefined)) {
      throw new Error('PhysicEntity: a batched entity takes its geometry, material and shadows from its batch');
    }
    if (batch) {
      const instance = new BatchInstance(batch, { position, quaternion, scale: instanceScale }, this);
      this.instance = batch.attach(instance, true);
      // One switch for the instance and anything hung on `three`, as for an ordinary mesh.
      let visible = true;
      Object.defineProperty(this.three, 'visible', {
        get: () => visible,
        set: (value: boolean) => {
          visible = value;
          batch.setVisible(instance, value);
        },
      });
    }

    this.mass = mass;
    this.shape = shape;
    shape.setMargin(margin);

    // The motion state is built from this pose, and the body reads its world and interpolation
    // transforms from the motion state, so all three start where the caller asked.
    scratchTransform.setIdentity();
    if (position) {
      scratchVec.setValue(position.x, position.y, position.z);
      scratchTransform.setOrigin(scratchVec);
      this.three.position.copy(position);
    }
    if (quaternion) {
      scratchQuat.setValue(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
      scratchTransform.setRotation(scratchQuat);
      this.three.quaternion.copy(quaternion);
    }

    // Only calculate inertia for non-static bodies (mass > 0); static bodies ignore it.
    scratchInertia.setValue(0, 0, 0);
    if (mass > 0 && inertia) scratchInertia.setValue(inertia.x, inertia.y, inertia.z);
    else if (mass > 0) shape.calculateLocalInertia(mass, scratchInertia);

    // btDefaultMotionState copies the transform; rbInfo copies the inertia and references the
    // motionState + shape by pointer — so rbInfo is free to destroy once the body is built (the
    // body keeps its own pointers to motionState + shape, which dispose() frees later).
    const motionState = new bullet.btDefaultMotionState(scratchTransform);
    const rbInfo = new bullet.btRigidBodyConstructionInfo(mass, motionState, shape, scratchInertia);
    this.body = new bullet.btRigidBody(rbInfo);
    bullet.destroy(rbInfo);

    // Dynamic bodies get some friction + damping so a shoved body doesn't slide/roll like
    // ice. (Static bodies keep Bullet's defaults.)
    if (mass > 0) {
      this.body.setFriction(0.8);
      this.body.setDamping(0.05, 0.2);
    }
    if (friction !== undefined) this.body.setFriction(friction);
    if (damping) this.body.setDamping(damping[0], damping[1]);
    if (!sleeps) this.body.setActivationState(DISABLE_DEACTIVATION);

    (this.body.getCollisionShape() as EntityShape).setEntityId(this.id)

    // Build the visual mesh when a geometry was supplied; some entities add their
    // own visuals instead (e.g. Grid's GridHelper).
    if (geometry) {
      this.mesh = new THREE.Mesh(geometry, material ?? createDefaultMaterial());
      this.mesh.castShadow = castShadow ?? true;
      this.mesh.receiveShadow = receiveShadow ?? true;
      this.three.add(this.mesh);
    }
  }

  registerPhysics(world: bullet.btDiscreteDynamicsWorld) {
    world.addRigidBody(this.body);
  }

  unregisterPhysics(world: bullet.btDiscreteDynamicsWorld) {
    world.removeRigidBody(this.body);
  }

  /**
   * Frees the body, its motion state and the shape, then the Three resources. The body must
   * already be out of the world: use `FPS.remove()`, which does both.
   */
  dispose() {
    if (this.disposed) return;
    const motionState = this.body.getMotionState();
    bullet.destroy(this.body);
    if (motionState) bullet.destroy(motionState);
    for (const child of ownedChildren.get(this.shape) ?? []) bullet.destroy(child);
    bullet.destroy(this.shape);
    this.instance?.remove();
    super.dispose();
  }

  /**
   * Where the body is, as a new vector. Setting it teleports the body and its mesh, and leaves
   * the body's velocity as it was. Many bodies are cheapest placed before `FPS.add()`.
   */
  get position(): THREE.Vector3 {
    const transform = this.body.getWorldTransform();
    const pos = transform.getOrigin();
    return new THREE.Vector3(pos.x(), pos.y(), pos.z());
  }

  set position(position: THREE.Vector3) {
    const transform = this.body.getWorldTransform();
    scratchVec.setValue(position.x, position.y, position.z); // reused — setOrigin copies it
    transform.setOrigin(scratchVec);
    this.body.setWorldTransform(transform);
    // Without these, a step that runs no substep writes the pre-teleport pose back to the motion state.
    this.body.setInterpolationWorldTransform(transform);
    this.body.getMotionState().setWorldTransform(transform);
    this.three.position.copy(position);
    this.instance?.setPose(position, this.three.quaternion);
  }

  /** How the body is turned, as a new quaternion. */
  get quaternion(): THREE.Quaternion {
    const r = this.body.getWorldTransform().getRotation();
    return new THREE.Quaternion(r.x(), r.y(), r.z(), r.w());
  }

  /** Its velocity, units/s, as a new vector. */
  get linearVelocity(): THREE.Vector3 {
    const v = this.body.getLinearVelocity();
    return new THREE.Vector3(v.x(), v.y(), v.z());
  }

  /** Its spin, rad/s about the world's axes, as a new vector. */
  get angularVelocity(): THREE.Vector3 {
    const w = this.body.getAngularVelocity();
    return new THREE.Vector3(w.x(), w.y(), w.z());
  }

  /** Pushes at the centre of mass until the next step, which clears it: apply it before every step. */
  applyCentralForce(force: THREE.Vector3Like) {
    scratchVec.setValue(force.x, force.y, force.z);
    this.body.applyCentralForce(scratchVec);
  }

  /** Turns about the centre of mass, in the world's axes, until the next step, which clears it. */
  applyTorque(torque: THREE.Vector3Like) {
    scratchVec.setValue(torque.x, torque.y, torque.z);
    this.body.applyTorque(scratchVec);
  }

  update(_delta: number = 0, _engine?: FPS): void {
    // Sync the mesh from the body for dynamic bodies (solver-driven). Static bodies
    // never move, so skip.
    if (this.mass > 0) {
      const transform = this.body.getWorldTransform();
      const pos = transform.getOrigin();
      const quat = transform.getRotation();

      this.three.position.set(pos.x(), pos.y(), pos.z());
      this.three.quaternion.set(quat.x(), quat.y(), quat.z(), quat.w());
      this.instance?.setPose(this.three.position, this.three.quaternion);
    }
  }
}
