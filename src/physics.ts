import * as THREE from 'three';
import * as bullet from 'bullet-ts';

import type { EntityShape } from './entity';

export const GRAVITY = 10

export type Physics = {
  world: bullet.btDiscreteDynamicsWorld;
  // Free the world AND its sub-objects (dispatcher/broadphase/solver/config/ghost
  // callback) — all WASM allocations the GC can't reclaim. Call after removing all bodies.
  dispose: () => void;
};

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

type closestCollision = {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  entityId?: string; // owning entity id of the hit shape (see setEntityId in the bullet-ts entry)
};

// Reused ray endpoints — raycasts run several times per frame (cursors/laser) but serially,
// so a shared pair of scratch vectors avoids allocating + freeing two Ammo objects each call.
const rayOrigin = new bullet.btVector3(0, 0, 0);
const rayDest = new bullet.btVector3(0, 0, 0);

export const computeClosestCollision = (world: bullet.btDiscreteDynamicsWorld, start: THREE.Vector3, end: THREE.Vector3): closestCollision | null => {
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
    // the engine's collision loop uses (manageCollisions in engine/index.tsx).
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

// Cast a ray from the camera through screen-centre and return the closest world
// collision plus the ray's far end. Shared by the engine cursors and /proto's
// look-at cursor so there is a single raycasting path.
export const raycastFromCamera = (
  camera: THREE.Camera,
  world: bullet.btDiscreteDynamicsWorld,
  range: number = 1000,
): { collision: closestCollision | null; end: THREE.Vector3 } => {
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
