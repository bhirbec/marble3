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
