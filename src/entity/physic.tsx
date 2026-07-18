import * as THREE from 'three';
import * as bullet from 'bullet-ts';

import type { FPS } from '../index';
import { GraphicEntity } from './graphic';

// Reused native scratches for construction + placement. Bullet copies what it reads (setOrigin,
// btDefaultMotionState, the rbInfo inertia) and never holds these, so one shared set is safe — and
// avoids leaking a btTransform/btVector3 per spawn and a btVector3 per `position` set (Ammo objects
// are not GC'd; a `new bullet.X` never freed stays in the WASM heap for the page's lifetime).
const scratchTransform = new bullet.btTransform();
const scratchInertia = new bullet.btVector3(0, 0, 0);
const scratchVec = new bullet.btVector3(0, 0, 0);

// bullet-ts patches getEntityId/setEntityId onto the collision-shape prototype at runtime
// (used to resolve a raycast/collision hit back to its owning entity). This typed view
// exposes them at the few call sites — declared once, instead of scattered `@ts-ignore`.
export type EntityShape = bullet.btCollisionShape & {
  getEntityId(): string;
  setEntityId(id: string): void;
};

export interface PhysicEntityOptions {
  mass?: number; // > 0 => dynamic (solver-driven). 0 => static (never moves) — or kinematic
                 // when the body also sets CF_KINEMATIC_OBJECT (see CharacterEntity). Default 1.
  shape: bullet.btCollisionShape;  // physics collision shape
  geometry?: THREE.BufferGeometry; // visual mesh geometry; when given, PhysicEntity builds
                                   // the mesh. Omit to supply your own visuals (e.g. a GridHelper).
  material?: THREE.Material;       // defaults to a random wireframe placeholder
  castShadow?: boolean;            // default true
  receiveShadow?: boolean;         // default true
}

// A random wireframe material — the placeholder used when a mesh has no material.
const createDefaultMaterial = () =>
  new THREE.MeshBasicMaterial({ color: Math.random() * 0xffffff, wireframe: true });

// Implemented by entities that own physics bodies. FPS.add()/remove() call these to
// wire the entity in/out of a world; `implements` makes tsc enforce conformance.
export interface PhysicsRegistrable {
  registerPhysics(world: bullet.btDiscreteDynamicsWorld): void;
  unregisterPhysics(world: bullet.btDiscreteDynamicsWorld): void;
}

export class PhysicEntity extends GraphicEntity implements PhysicsRegistrable {
  body: bullet.btRigidBody;
  shape: bullet.btCollisionShape;
  mass: number;
  // The visual mesh, set when a `geometry` was supplied (subclasses that add their own
  // visuals leave it undefined). Exposed so subclasses can tweak it (e.g. WorldGate's
  // focus glow) without re-finding it in `this.three.children`.
  protected mesh?: THREE.Mesh;

  constructor({
    mass = 1,
    shape,
    geometry,
    material,
    castShadow = true,
    receiveShadow = true,
  }: PhysicEntityOptions) {
    super();

    this.mass = mass;
    this.shape = shape;
    shape.setMargin(0.05);

    // Identity initial pose (the entity is placed via `position` after add). setIdentity() already
    // zeroes the origin + sets an identity rotation, so no separate origin/rotation vectors are needed.
    scratchTransform.setIdentity();

    // Only calculate inertia for non-static bodies (mass > 0); static bodies ignore it.
    scratchInertia.setValue(0, 0, 0);
    if (mass > 0) {
      shape.calculateLocalInertia(mass, scratchInertia);
    }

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

    (this.body.getCollisionShape() as EntityShape).setEntityId(this.id)

    // Build the visual mesh when a geometry was supplied; some entities add their
    // own visuals instead (e.g. Grid's GridHelper).
    if (geometry) {
      this.mesh = new THREE.Mesh(geometry, material ?? createDefaultMaterial());
      this.mesh.castShadow = castShadow;
      this.mesh.receiveShadow = receiveShadow;
      this.three.add(this.mesh);
    }
  }

  // Registration into a physics world is driven by FPS.add()/remove(), not the
  // constructor, so the world is passed in explicitly (no global).
  registerPhysics(world: bullet.btDiscreteDynamicsWorld) {
    world.addRigidBody(this.body);
  }

  unregisterPhysics(world: bullet.btDiscreteDynamicsWorld) {
    world.removeRigidBody(this.body);
  }

  // Free the Ammo (WASM) objects this entity owns, then the Three resources. Assumes the
  // body was already removed from the world (FPS.remove → unregisterPhysics) so the solver
  // isn't left holding a destroyed body.
  dispose() {
    if (this.disposed) return;
    const motionState = this.body.getMotionState();
    bullet.destroy(this.body);
    if (motionState) bullet.destroy(motionState);
    bullet.destroy(this.shape);
    super.dispose();
  }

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
    this.three.position.copy(position);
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
    }
  }
};
