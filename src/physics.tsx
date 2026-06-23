import * as THREE from 'three';
import { ammo, Ammo } from './ammo';

export const GRAVITY = 10

export const CreatePhysics = (): Ammo.btDiscreteDynamicsWorld => {
  // Set up the physics world
  const collisionConfiguration = new ammo.btDefaultCollisionConfiguration();
  const dispatcher = new ammo.btCollisionDispatcher(collisionConfiguration);
  const overlappingPairCache = new ammo.btDbvtBroadphase();
  const solver = new ammo.btSequentialImpulseConstraintSolver();
  const physicsWorld = new ammo.btDiscreteDynamicsWorld(
    dispatcher,
    overlappingPairCache as any as Ammo.btBroadphaseInterface,
    solver,
    collisionConfiguration
  );
  physicsWorld.setGravity(new ammo.btVector3(0, -GRAVITY, 0));

  // Needed for ghost object
  const broadphase = physicsWorld.getBroadphase();
  const paircache = broadphase.getOverlappingPairCache()
  paircache.setInternalGhostPairCallback(new ammo.btGhostPairCallback());

  return physicsWorld
}

export type SweepHit = {
  fraction: number; // 0..1 along the sweep where the hit occurred
  point: THREE.Vector3;
  normal: THREE.Vector3; // world-space surface normal at the hit
};

// Convex-sweep `shape` from `start` to `end` and return the closest blocking hit (or
// null). Used by our character controller's collide-and-slide. NOTE: this does not
// exclude any object — the caller must remove its own body from the world first so the
// sweep doesn't immediately hit itself (no JS-subclassable convex callback exists).
export const sweep = (
  world: Ammo.btDiscreteDynamicsWorld,
  shape: Ammo.btConvexShape,
  start: THREE.Vector3,
  end: THREE.Vector3,
): SweepHit | null => {
  const fromV = new ammo.btVector3(start.x, start.y, start.z);
  const toV = new ammo.btVector3(end.x, end.y, end.z);

  const fromT = new ammo.btTransform(); fromT.setIdentity(); fromT.setOrigin(fromV);
  const toT = new ammo.btTransform(); toT.setIdentity(); toT.setOrigin(toV);

  const cb = new ammo.ClosestConvexResultCallback(fromV, toV);
  world.convexSweepTest(shape, fromT, toT, cb, 0);

  let hit: SweepHit | null = null;
  if (cb.hasHit()) {
    const p = cb.get_m_hitPointWorld();
    const n = cb.get_m_hitNormalWorld();
    hit = {
      fraction: cb.get_m_closestHitFraction(),
      point: new THREE.Vector3(p.x(), p.y(), p.z()),
      normal: new THREE.Vector3(n.x(), n.y(), n.z()),
    };
  }

  ammo.destroy(fromV);
  ammo.destroy(toV);
  ammo.destroy(fromT);
  ammo.destroy(toT);
  ammo.destroy(cb);
  return hit;
}

type closestCollision = {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  entityId?: string; // owning entity id of the hit shape (see setEntityId in ammo.tsx)
};

export const computeClosestCollision = (world: Ammo.btDiscreteDynamicsWorld, start: THREE.Vector3, end: THREE.Vector3): closestCollision | null => {
  const origin = new ammo.btVector3(start.x, start.y, start.z);
  const dest = new ammo.btVector3(end.x, end.y, end.z);

  // Using ClosestRayResultCallback for the most efficient query
  const rayCallback = new ammo.ClosestRayResultCallback(origin, dest);

  // Perform the ray test
  world.rayTest(origin, dest, rayCallback);

  let closestCollision = null;
  if (rayCallback.hasHit()) {
    // Extract the hit point and normal directly from the callback
    const hitPointWorld = rayCallback.get_m_hitPointWorld();
    const hitNormalWorld = rayCallback.get_m_hitNormalWorld();

    // Resolve the hit collision object back to its engine entity id — same pattern
    // the engine's collision loop uses (manageCollisions in engine/index.tsx).
    const hitObject = rayCallback.get_m_collisionObject();
    // @ts-ignore — getEntityId is patched onto the shape prototype in ammo.tsx
    const entityId: string | undefined = hitObject.getCollisionShape().getEntityId();

    closestCollision = {
      position: new THREE.Vector3(hitPointWorld.x(), hitPointWorld.y(), hitPointWorld.z()),
      normal: new THREE.Vector3(hitNormalWorld.x(), hitNormalWorld.y(), hitNormalWorld.z()),
      distance: start.distanceTo(new THREE.Vector3(hitPointWorld.x(), hitPointWorld.y(), hitPointWorld.z())),
      entityId,
    };
  }

  // Clean up the temporary Ammo objects to prevent memory leaks
  ammo.destroy(origin);
  ammo.destroy(dest);
  ammo.destroy(rayCallback);

  return closestCollision;
}

// Cast a ray from the camera through screen-centre and return the closest world
// collision plus the ray's far end. Shared by the engine cursors and /home's
// look-at cursor so there is a single raycasting path.
export const raycastFromCamera = (
  camera: THREE.Camera,
  world: Ammo.btDiscreteDynamicsWorld,
  range: number = 1000,
): { collision: closestCollision | null; end: THREE.Vector3 } => {
  camera.updateWorldMatrix(true, false); // use this frame's camera pose
  const dir = camera.getWorldDirection(new THREE.Vector3()).normalize();
  const start = camera.getWorldPosition(new THREE.Vector3());
  const end = new THREE.Vector3().addVectors(start, dir.multiplyScalar(range));
  return { collision: computeClosestCollision(world, start, end), end };
}
