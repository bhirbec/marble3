import * as THREE from 'three';
import { ammo, Ammo } from './ammo';

const GRAVITY = 10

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

// Builds a ghost + kinematic character controller for `shape`. The caller is
// responsible for adding them to a physics world (see KinematicEntity.registerPhysics).
export const createCharacterController = (shape: Ammo.btCollisionShape) => {
    const transform = new ammo.btTransform();
    transform.setIdentity();
    transform.setOrigin(new ammo.btVector3(0, 0, 0));
    transform.setRotation(new ammo.btQuaternion(0, 0, 0, 0));

    const ghost = new ammo.btPairCachingGhostObject();
    ghost.setWorldTransform(transform);
    ghost.setCollisionShape(shape);
    ghost.setCollisionFlags(2); // CF_CHARACTER_OBJECT
    ghost.activate(true);

    const controller = new ammo.btKinematicCharacterController(ghost, shape, 0.35, 1);
    controller.setUseGhostSweepTest(true);
    controller.setUpInterpolate(true);
    controller.setGravity(GRAVITY);
    controller.setMaxSlope(Math.PI / 3);
    controller.canJump();
    controller.setJumpSpeed(GRAVITY/2);
    controller.setMaxJumpHeight(10);

    return { ghost, controller };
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
