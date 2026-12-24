import type { FPS } from '../../src/index';
import type { GraphicEntity } from '../../src/entity';
import { LocalPhysics } from '../../src/physics';

/* The part of an FPS its entities use — its physics, the entity map, add/remove and the frame's
   step-then-update — without the WebGLRenderer an FPS constructs, which jsdom cannot. */
export function createWorld() {
  const physics = new LocalPhysics();
  const entities: Record<string, GraphicEntity> = {};
  const remove = (entity: GraphicEntity) => {
    physics.remove(entity);
    delete entities[entity.id];
    entity.dispose();
  };
  const engine = { physics, world: physics.world, entities, remove } as unknown as FPS;
  return {
    world: physics.world,
    physics,
    engine,
    add<T extends GraphicEntity>(entity: T): T {
      physics.add(entity);
      entities[entity.id] = entity;
      return entity;
    },
    remove,
    step(frames = 1, dt = 1 / 60) {
      for (let i = 0; i < frames; i++) {
        physics.step(dt, 2, 1 / 60);
        physics.dispatchContacts();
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

/* Bullet exposes no body count, so count through the world's own add/remove. */
export function countBodies(world: World['world']) {
  const counts = { live: 0, added: 0 };
  const add = world.addRigidBody.bind(world);
  const remove = world.removeRigidBody.bind(world);
  world.addRigidBody = (body) => { counts.live++; counts.added++; return add(body); };
  world.removeRigidBody = (body) => { counts.live--; return remove(body); };
  return counts;
}
