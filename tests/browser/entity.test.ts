import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CreatePhysics, type Physics } from '../../src/physics';
import { Box } from '../../src/object';
import { Cleanup, GraphicEntity } from '../../src/entity';

/* bullet-ts exposes no body count, so wrap add/removeRigidBody — the same accounting the
   engine-lifecycle browser test uses on a full FPS world. */
const countBodies = (physics: Physics) => {
  const counts = { live: 0 };
  const world = physics.world;
  const add = world.addRigidBody.bind(world);
  const remove = world.removeRigidBody.bind(world);
  world.addRigidBody = (body) => { counts.live++; return add(body); };
  world.removeRigidBody = (body) => { counts.live--; return remove(body); };
  return counts;
};

let physics: Physics;
beforeEach(() => { physics = CreatePhysics(); });
afterEach(() => { physics.dispose(); });

describe('PhysicEntity registration', () => {
  it('register adds exactly one rigid body; unregister removes it', () => {
    const counts = countBodies(physics);
    const box = new Box();
    expect(counts.live).toBe(0);
    box.registerPhysics(physics.world);
    expect(counts.live).toBe(1);
    box.unregisterPhysics(physics.world);
    expect(counts.live).toBe(0);
    box.dispose();
  });

  it('dispose is idempotent', () => {
    const box = new Box();
    box.dispose();
    expect(() => box.dispose()).not.toThrow();
  });
});

describe('GraphicEntity', () => {
  it('has no physics registration hooks', () => {
    const g = new GraphicEntity();
    expect('registerPhysics' in g).toBe(false);
    g.dispose();
  });
});

describe('Cleanup', () => {
  it('runs its teardown exactly once, on dispose', () => {
    const teardown = vi.fn();
    const cleanup = new Cleanup(teardown);
    expect(teardown).not.toHaveBeenCalled();
    cleanup.dispose();
    cleanup.dispose();
    expect(teardown).toHaveBeenCalledOnce();
  });
});
