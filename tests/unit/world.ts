import type { FPS } from '../../src/index';
import type { GraphicEntity, PhysicsRegistrable } from '../../src/entity';
import { CreatePhysics } from '../../src/physics';

const registrable = (e: unknown): e is PhysicsRegistrable =>
  typeof (e as PhysicsRegistrable).registerPhysics === 'function';

/* The part of an FPS its entities use — the physics world, the entity map, add/remove and the
   frame's step-then-update — without the WebGLRenderer an FPS constructs, which jsdom cannot. */
export function createWorld() {
  const physics = CreatePhysics();
  const entities: Record<string, GraphicEntity> = {};
  const remove = (entity: GraphicEntity) => {
    if (registrable(entity)) entity.unregisterPhysics(physics.world);
    delete entities[entity.id];
    entity.dispose();
  };
  const engine = { world: physics.world, entities, remove } as unknown as FPS;
  return {
    world: physics.world,
    engine,
    add<T extends GraphicEntity>(entity: T): T {
      entities[entity.id] = entity;
      if (registrable(entity)) entity.registerPhysics(physics.world);
      return entity;
    },
    remove,
    step(frames = 1, dt = 1 / 60) {
      for (let i = 0; i < frames; i++) {
        physics.world.stepSimulation(dt, 2, 1 / 60);
        for (const entity of Object.values(entities)) entity.update(dt, engine);
      }
    },
    dispose() {
      Object.values(entities).forEach(remove);
      physics.dispose();
    },
  };
}

export type World = ReturnType<typeof createWorld>;

/* bullet-ts exposes no body count, so count through the world's own add/remove. */
export function countBodies(world: World['world']) {
  const counts = { live: 0, added: 0 };
  const add = world.addRigidBody.bind(world);
  const remove = world.removeRigidBody.bind(world);
  world.addRigidBody = (body) => { counts.live++; counts.added++; return add(body); };
  world.removeRigidBody = (body) => { counts.live--; return remove(body); };
  return counts;
}
