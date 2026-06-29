import * as THREE from 'three';
import * as bullet from 'bullet-ts';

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
    overlappingPairCache as any as bullet.btBroadphaseInterface,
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

export const computeClosestCollision = (world: bullet.btDiscreteDynamicsWorld, start: THREE.Vector3, end: THREE.Vector3): closestCollision | null => {
  const origin = new bullet.btVector3(start.x, start.y, start.z);
  const dest = new bullet.btVector3(end.x, end.y, end.z);

  // Using ClosestRayResultCallback for the most efficient query
  const rayCallback = new bullet.ClosestRayResultCallback(origin, dest);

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
    // @ts-ignore — getEntityId is patched onto the shape prototype by the bullet-ts entry
    const entityId: string | undefined = hitObject.getCollisionShape().getEntityId();

    closestCollision = {
      position: new THREE.Vector3(hitPointWorld.x(), hitPointWorld.y(), hitPointWorld.z()),
      normal: new THREE.Vector3(hitNormalWorld.x(), hitNormalWorld.y(), hitNormalWorld.z()),
      distance: start.distanceTo(new THREE.Vector3(hitPointWorld.x(), hitPointWorld.y(), hitPointWorld.z())),
      entityId,
    };
  }

  // Clean up the temporary Ammo objects to prevent memory leaks
  bullet.destroy(origin);
  bullet.destroy(dest);
  bullet.destroy(rayCallback);

  return closestCollision;
}

// Cast a ray from the camera through screen-centre and return the closest world
// collision plus the ray's far end. Shared by the engine cursors and /home's
// look-at cursor so there is a single raycasting path.
export const raycastFromCamera = (
  camera: THREE.Camera,
  world: bullet.btDiscreteDynamicsWorld,
  range: number = 1000,
): { collision: closestCollision | null; end: THREE.Vector3 } => {
  camera.updateWorldMatrix(true, false); // use this frame's camera pose
  const dir = camera.getWorldDirection(new THREE.Vector3()).normalize();
  const start = camera.getWorldPosition(new THREE.Vector3());
  const end = new THREE.Vector3().addVectors(start, dir.multiplyScalar(range));
  return { collision: computeClosestCollision(world, start, end), end };
}
