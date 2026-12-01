import type { Object3D } from 'three';

import * as bullet from 'marble3/bullet';
import { PhysicEntity } from 'marble3/entity';
import { StaticMesh } from 'marble3/entity/static-mesh';
import { convexHullShape } from 'marble3/object';
import { CreatePhysics } from 'marble3/physics';

/* The hero scenes' physics: the engine's own Bullet world and entities, without the FPS class
   around them (its renderer is the window's, with a loading screen and a HUD). Imported after the
   hero's first frame, since this is what brings the 1.2 MB of Bullet. */

export { bullet, convexHullShape, PhysicEntity, StaticMesh };

const DISABLE_DEACTIVATION = 4;
const CF_KINEMATIC = 2;

export type BodyOptions = {
  mass?: number;
  friction?: number;
  restitution?: number;
  /** [linear, angular]. */
  damping?: [number, number];
  /** Moved by the scene, not the solver: it pushes dynamic bodies and nothing pushes it. */
  kinematic?: boolean;
};

export class World {
  readonly world: bullet.btDiscreteDynamicsWorld;
  /** Below 1 the simulation runs in slow motion, still one step per frame. */
  timeScale = 1;
  /** Milliseconds the last step took. */
  stepMs = 0;
  private bodies = new Set<PhysicEntity>();
  private free: () => void;
  private transform = new bullet.btTransform();
  private vec = new bullet.btVector3(0, 0, 0);
  private quat = new bullet.btQuaternion(0, 0, 0, 1);

  constructor(private scene: Object3D) {
    const physics = CreatePhysics();
    this.world = physics.world;
    this.free = physics.dispose;
  }

  get count() {
    return this.bodies.size;
  }

  add<T extends PhysicEntity>(entity: T): T {
    this.scene.add(entity.three);
    entity.registerPhysics(this.world);
    this.bodies.add(entity);
    return entity;
  }

  /** A body shaped `shape` whose visuals are `visual`, standing where `visual` stood. */
  body(shape: bullet.btCollisionShape, visual: Object3D | undefined, { mass = 1, friction = 0.5, restitution = 0, damping = [0, 0.05], kinematic = false }: BodyOptions = {}) {
    const entity = new PhysicEntity({ mass: kinematic ? 0 : mass, shape });
    if (visual) {
      const { position, quaternion } = visual;
      this.place(entity, position.x, position.y, position.z, quaternion.x, quaternion.y, quaternion.z, quaternion.w);
      visual.position.set(0, 0, 0);
      visual.quaternion.identity();
      entity.three.add(visual);
    }
    const { body } = entity;
    body.setFriction(friction);
    body.setRestitution(restitution);
    if (mass > 0 && !kinematic) body.setDamping(damping[0], damping[1]);
    // A handful of bodies: none may fall asleep while a scene tilts gravity or re-racks them.
    if (mass > 0 || kinematic) body.setActivationState(DISABLE_DEACTIVATION);
    if (kinematic) body.setCollisionFlags(body.getCollisionFlags() | CF_KINEMATIC);
    return this.add(entity);
  }

  sphere(radius: number, visual?: Object3D, options?: BodyOptions) {
    return this.body(new bullet.btSphereShape(radius), visual, options);
  }

  /** `width`, `height`, `depth` are full sizes. Static unless a mass is given. */
  box(width: number, height: number, depth: number, visual?: Object3D, options: BodyOptions = {}) {
    this.vec.setValue(width / 2, height / 2, depth / 2);
    return this.body(new bullet.btBoxShape(this.vec), visual, { mass: 0, ...options });
  }

  /** An upright cylinder (axis y). Static unless a mass is given. */
  cylinder(radius: number, height: number, visual?: Object3D, options: BodyOptions = {}) {
    this.vec.setValue(radius, height / 2, radius);
    return this.body(new bullet.btCylinderShape(this.vec), visual, { mass: 0, ...options });
  }

  /** Puts a body somewhere, at rest unless told otherwise. */
  place(entity: PhysicEntity, x: number, y: number, z: number, qx = 0, qy = 0, qz = 0, qw = 1) {
    const { transform, vec, quat } = this;
    vec.setValue(x, y, z);
    quat.setValue(qx, qy, qz, qw);
    transform.setIdentity();
    transform.setOrigin(vec);
    transform.setRotation(quat);
    entity.body.setWorldTransform(transform);
    entity.body.getMotionState()?.setWorldTransform(transform);
    entity.three.position.set(x, y, z);
    entity.three.quaternion.set(qx, qy, qz, qw);
  }

  velocity(entity: PhysicEntity, x: number, y: number, z: number) {
    this.vec.setValue(x, y, z);
    entity.body.setLinearVelocity(this.vec);
  }

  spin(entity: PhysicEntity, x: number, y: number, z: number) {
    this.vec.setValue(x, y, z);
    entity.body.setAngularVelocity(this.vec);
  }

  speed(entity: PhysicEntity) {
    return entity.body.getLinearVelocity().length();
  }

  /** Where bodies touch right now, as x, y, z triples. */
  contacts(into: number[]) {
    into.length = 0;
    const dispatcher = this.world.getDispatcher();
    for (let i = 0; i < dispatcher.getNumManifolds(); i++) {
      const manifold = dispatcher.getManifoldByIndexInternal(i);
      for (let j = 0; j < manifold.getNumContacts(); j++) {
        const point = manifold.getContactPoint(j);
        if (point.getDistance() > 0.02) continue;
        const p = point.getPositionWorldOnB();
        into.push(p.x(), p.y(), p.z());
      }
    }
    return into;
  }

  gravity(x: number, y: number, z: number) {
    this.vec.setValue(x, y, z);
    this.world.setGravity(this.vec);
  }

  remove(entity: PhysicEntity) {
    entity.unregisterPhysics(this.world);
    this.bodies.delete(entity);
    // Its visuals stay the scene's to free: entities share geometries, and dispose() would free them.
    entity.three.clear();
    entity.dispose();
  }

  step(dt: number) {
    const started = performance.now();
    // The fixed step shrinks with the time scale, so slow motion still moves on every frame.
    this.world.stepSimulation(Math.min(dt, 0.1) * this.timeScale, 3, this.timeScale / 60);
    this.stepMs = performance.now() - started;
    const { transform } = this;
    for (const entity of this.bodies) {
      if (entity.mass <= 0) continue;
      // The motion state holds the pose interpolated to this frame; the body's own is the last step's.
      entity.body.getMotionState().getWorldTransform(transform);
      const [p, q] = [transform.getOrigin(), transform.getRotation()];
      entity.three.position.set(p.x(), p.y(), p.z());
      entity.three.quaternion.set(q.x(), q.y(), q.z(), q.w());
    }
  }

  dispose() {
    for (const entity of [...this.bodies]) this.remove(entity);
    bullet.destroy(this.transform);
    bullet.destroy(this.vec);
    bullet.destroy(this.quat);
    this.free();
  }
}
