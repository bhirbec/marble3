import * as THREE from 'three';
import { ammo } from './ammo';
import Ammo from 'ammo'

const GRAVITY = 10

export let physics : Ammo.btDiscreteDynamicsWorld;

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

  physics = physicsWorld;
  return physicsWorld
}

export const createCharacterController = (size: number) => {
    // Setup Ammo.js physics representation
    const transform = new ammo.btTransform();
    transform.setIdentity();
    transform.setOrigin(new ammo.btVector3(0, size, 0));
    transform.setRotation(new ammo.btQuaternion(0, 0, 0, 0));

    const shape = new ammo.btSphereShape(size);
    // TODO new ammo.btCapsuleShape(size / 2, size * 2)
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

    physics.addCollisionObject(ghost, 32, -1);
    physics.addAction(controller);

    return { ghost, controller };
}

type closestCollision = {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
};

export const computeClosestCollision = (start: THREE.Vector3, end: THREE.Vector3): closestCollision | null => {
  const origin = new ammo.btVector3(start.x, start.y, start.z);
  const dest = new ammo.btVector3(end.x, end.y, end.z);

  // Using ClosestRayResultCallback for the most efficient query
  const rayCallback = new ammo.ClosestRayResultCallback(origin, dest);

  // Perform the ray test
  physics.rayTest(origin, dest, rayCallback);

  let closestCollision = null;
  if (rayCallback.hasHit()) {
    // Extract the hit point and normal directly from the callback
    const hitPointWorld = rayCallback.get_m_hitPointWorld();
    const hitNormalWorld = rayCallback.get_m_hitNormalWorld();

    closestCollision = {
      position: new THREE.Vector3(hitPointWorld.x(), hitPointWorld.y(), hitPointWorld.z()),
      normal: new THREE.Vector3(hitNormalWorld.x(), hitNormalWorld.y(), hitNormalWorld.z()),
      distance: start.distanceTo(new THREE.Vector3(hitPointWorld.x(), hitPointWorld.y(), hitPointWorld.z()))
    };
  }

  // Clean up the temporary Ammo objects to prevent memory leaks
  ammo.destroy(origin);
  ammo.destroy(dest);
  ammo.destroy(rayCallback);

  return closestCollision;
}
