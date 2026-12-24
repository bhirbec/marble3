import * as THREE from 'three';
import * as bullet from './bullet';

import type { GraphicEntity } from './entity/graphic';
import type { PhysicsRegistrable } from './entity/physic';

/** The downward acceleration of every world, in units/s². */
export const GRAVITY = 10

/** A Bullet world and the function that frees it; what `CreatePhysics()` returns. */
export type Physics = {
  world: bullet.btDiscreteDynamicsWorld;
  /**
   * Frees the world and the Bullet objects behind it, which no garbage collector reclaims.
   * Remove and dispose every body first.
   */
  dispose: () => void;
};

/**
 * Creates a bare Bullet dynamics world with gravity along −y. `LocalPhysics` builds on one; call
 * this for a world to manage by hand, in a test or a worker.
 */
export const CreatePhysics = (): Physics => {
  // Set up the physics world
  const collisionConfiguration = new bullet.btDefaultCollisionConfiguration();
  const dispatcher = new bullet.btCollisionDispatcher(collisionConfiguration);
  const overlappingPairCache = new bullet.btDbvtBroadphase();
  const solver = new bullet.btSequentialImpulseConstraintSolver();
  const world = new bullet.btDiscreteDynamicsWorld(
    dispatcher,
    overlappingPairCache as unknown as bullet.btBroadphaseInterface,
    solver,
    collisionConfiguration
  );

  const gravity = new bullet.btVector3(0, -GRAVITY, 0);
  world.setGravity(gravity);
  bullet.destroy(gravity); // copied into the world

  // Needed for ghost objects (kinematic overlap detection).
  const ghostPairCallback = new bullet.btGhostPairCallback();
  world.getBroadphase().getOverlappingPairCache().setInternalGhostPairCallback(ghostPairCallback);

  const dispose = () => {
    bullet.destroy(world);
    bullet.destroy(solver);
    bullet.destroy(overlappingPairCache);
    bullet.destroy(dispatcher);
    bullet.destroy(collisionConfiguration);
    bullet.destroy(ghostPairCallback);
  };

  return { world, dispose };
}

// Duck-typed: cursors, sky and other GraphicEntity-only entities have no bodies to register.
const isPhysicsRegistrable = (e: unknown): e is PhysicsRegistrable =>
  typeof (e as PhysicsRegistrable | undefined)?.registerPhysics === 'function';

// The LocalPhysics each entity's bodies are in. Bullet keeps one broadphase handle per body, so a
// body added to a second world corrupts the first, and freeing it there leaves the first a dangling one.
const holders = new WeakMap<GraphicEntity, LocalPhysics>();

const pairKey = (a: string, b: string) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/**
 * A Bullet world on this page and the entities whose bodies are in it: what an `FPS` simulates.
 * Each one is a world of its own, and any number can run side by side. An entity is in one at a
 * time: `add()` throws for one already in a world, and `remove()` for one in another.
 */
export class LocalPhysics {
  // Unset once disposed.
  private physics?: Physics;
  // By id: contacts resolve to these.
  private entities = new Map<string, GraphicEntity>();
  private contacts = new Map<string, (a: GraphicEntity, b: GraphicEntity) => void>();

  constructor() {
    this.physics = CreatePhysics();
  }

  /** The Bullet world. Throws once disposed, instead of handing out freed memory. */
  get world(): bullet.btDiscreteDynamicsWorld {
    if (!this.physics) throw new Error('LocalPhysics: the world was disposed');
    return this.physics.world;
  }

  /** Puts the entity's bodies in the world through its `registerPhysics`, when it has any. */
  add(entity: GraphicEntity) {
    if (!isPhysicsRegistrable(entity)) return;
    const holder = holders.get(entity);
    if (holder) throw new Error(`LocalPhysics.add: entity ${entity.id} is already in ${holder === this ? 'this' : 'another'} world`);
    entity.registerPhysics(this.world);
    holders.set(entity, this);
    this.entities.set(entity.id, entity);
  }

  /** Takes the entity's bodies out of the world. Does nothing for an entity in none. */
  remove(entity: GraphicEntity) {
    if (!isPhysicsRegistrable(entity)) return;
    const holder = holders.get(entity);
    if (!holder) return;
    if (holder !== this) throw new Error(`LocalPhysics.remove: entity ${entity.id} is in another world`);
    entity.unregisterPhysics(this.world);
    holders.delete(entity);
    this.entities.delete(entity.id);
  }

  /** Advances the world `delta` seconds in fixed steps of `timeStep`, at most `maxSubSteps` of them. */
  step(delta: number, maxSubSteps: number, timeStep: number) {
    this.world.stepSimulation(delta, maxSubSteps, timeStep);
  }

  /**
   * Calls `callback` from `dispatchContacts()` while the two entities' bodies touch. One callback
   * per pair: registering the pair again, in either order, replaces it.
   */
  onContact<E extends GraphicEntity>(a: E, b: E, callback: (a: E, b: E) => void) {
    this.contacts.set(pairKey(a.id, b.id), callback as (a: GraphicEntity, b: GraphicEntity) => void);
  }

  /** Runs the `onContact` callbacks of the pairs touching after the last step, with the two in Bullet's order. */
  dispatchContacts() {
    // With nothing subscribed the manifold scan is skipped: a dense pile has thousands of pairs,
    // each a call into WASM, to match none.
    if (this.contacts.size === 0) return;

    const dispatcher = this.world.getDispatcher();
    const numManifolds = dispatcher.getNumManifolds();
    for (let i = 0; i < numManifolds; i++) {
      const manifold = dispatcher.getManifoldByIndexInternal(i);
      // Shapes carry their entity's id (EntityShape): setUserPointer proved unreliable for it.
      const a = this.entities.get((manifold.getBody0().getCollisionShape() as EntityShape).getEntityId());
      const b = this.entities.get((manifold.getBody1().getCollisionShape() as EntityShape).getEntityId());
      if (!a || !b) continue;
      const callback = this.contacts.get(pairKey(a.id, b.id));
      if (!callback) continue;

      const numContacts = manifold.getNumContacts();
      // A ghost object's overlap has a manifold and no contact point.
      if (numContacts === 0) {
        callback(a, b);
        continue;
      }
      for (let j = 0; j < numContacts; j++) {
        if (manifold.getContactPoint(j).getDistance() < 0) {
          callback(a, b);
          break;
        }
      }
    }
  }

  /**
   * Frees the world. Idempotent. Throws while entities are still in it, rather than leave their
   * bodies pointing into freed memory: remove them first.
   */
  dispose() {
    if (!this.physics) return;
    if (this.entities.size > 0) throw new Error(`LocalPhysics.dispose: ${this.entities.size} entities are still in the world`);
    this.contacts.clear();
    this.physics.dispose();
    this.physics = undefined;
  }
}

/**
 * A collision shape that carries the id of the entity owning it, so a ray or contact hit can be
 * resolved back to that entity.
 */
export type EntityShape = bullet.btCollisionShape & {
  getEntityId(): string;
  setEntityId(id: string): void;
};

// Bullet has no place for a string on a shape, so the id is kept on the shape's JavaScript
// wrapper: the bindings hand back the same wrapper every time a body returns its shape.
const shapes = bullet.btCollisionShape.prototype as EntityShape & { entityId: string };
shapes.setEntityId = function (id) { this.entityId = id; };
shapes.getEntityId = function () { return this.entityId; };

/** What a ray hit. */
export type RayHit = {
  /** The point of impact, in world space. */
  position: THREE.Vector3;
  /** The surface normal there. */
  normal: THREE.Vector3;
  /** From the start of the ray. */
  distance: number;
  /**
   * The entity owning the body hit, as `fps.entities[entityId]`. Unset for a body no entity put
   * there, such as streamed terrain.
   */
  entityId?: string;
};

// Reused ray endpoints — raycasts run several times per frame (cursors/laser) but serially,
// so a shared pair of scratch vectors avoids allocating + freeing two Bullet objects each call.
const rayOrigin = new bullet.btVector3(0, 0, 0);
const rayDest = new bullet.btVector3(0, 0, 0);

/** Casts a ray from `start` to `end` and returns the first body it meets, or null. Characters are hit like any body. */
export const computeClosestCollision = (world: bullet.btDiscreteDynamicsWorld, start: THREE.Vector3, end: THREE.Vector3): RayHit | null => {
  rayOrigin.setValue(start.x, start.y, start.z);
  rayDest.setValue(end.x, end.y, end.z);

  // Using ClosestRayResultCallback for the most efficient query
  const rayCallback = new bullet.ClosestRayResultCallback(rayOrigin, rayDest);

  // Perform the ray test
  world.rayTest(rayOrigin, rayDest, rayCallback);

  let closestCollision = null;
  if (rayCallback.hasHit()) {
    // Extract the hit point and normal directly from the callback
    const hitPointWorld = rayCallback.get_m_hitPointWorld();
    const hitNormalWorld = rayCallback.get_m_hitNormalWorld();

    // Resolve the hit collision object back to its engine entity id — same pattern
    // the engine's collision loop uses (LocalPhysics.dispatchContacts).
    const hitObject = rayCallback.get_m_collisionObject();
    const entityId: string | undefined = (hitObject.getCollisionShape() as EntityShape).getEntityId();

    const position = new THREE.Vector3(hitPointWorld.x(), hitPointWorld.y(), hitPointWorld.z());
    closestCollision = {
      position,
      normal: new THREE.Vector3(hitNormalWorld.x(), hitNormalWorld.y(), hitNormalWorld.z()),
      distance: start.distanceTo(position),
      entityId,
    };
  }

  // The endpoints are reused scratch; only the callback is per-call.
  bullet.destroy(rayCallback);

  return closestCollision;
}

/**
 * Casts a ray `range` units long from the camera through the centre of the screen. Returns what
 * it hit first, or null, and the point where the ray ends.
 */
export const raycastFromCamera = (
  camera: THREE.Camera,
  world: bullet.btDiscreteDynamicsWorld,
  range: number = 1000,
): { collision: RayHit | null; end: THREE.Vector3 } => {
  camera.updateWorldMatrix(true, false); // use this frame's camera pose
  const dir = camera.getWorldDirection(scratchDir).normalize();
  const start = camera.getWorldPosition(scratchStart);
  // `end` is returned (the laser holds it), so it stays freshly allocated; dir/start are
  // transient and reuse module scratch.
  const end = new THREE.Vector3().addVectors(start, dir.multiplyScalar(range));
  return { collision: computeClosestCollision(world, start, end), end };
}

const scratchDir = new THREE.Vector3();
const scratchStart = new THREE.Vector3();
