import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FPS, disposeGame } from '../../src/index';
import { Box } from '../../src/object';
import { LocalPhysics, computeClosestCollision } from '../../src/physics';

/* Which physics an FPS steps, and who frees it. */

const mounted: HTMLElement[] = [];
afterEach(() => {
  mounted.forEach((el) => { disposeGame(el); el.remove(); });
  mounted.length = 0;
});

const start = (fps: FPS) => {
  const el = fps.start({ camera: new THREE.PerspectiveCamera() });
  document.body.appendChild(el);
  mounted.push(el);
  return el;
};

const floor = () => new Box({ width: 20, height: 1, depth: 20, mass: 0 });
const crate = (y = 3) => new Box({ position: new THREE.Vector3(0, y, 0) });
const rayDown = (physics: LocalPhysics) =>
  computeClosestCollision(physics.world, new THREE.Vector3(0, 10, 0), new THREE.Vector3(0, -5, 0));

describe('FPS physics', () => {
  it('new FPS() makes its own physics and frees it with the game', () => {
    const fps = new FPS();
    expect(fps.physics).toBeInstanceOf(LocalPhysics);
    expect(fps.world).toBe(fps.physics.world);
    const box = crate();
    fps.add(box);
    expect(rayDown(fps.physics)?.entityId).toBe(box.id);

    fps.dispose();
    expect(() => fps.physics.world).toThrow(/disposed/);
    fps.dispose();
  });

  it('new FPS({ physics }) simulates in that physics and leaves it to its owner', async () => {
    const physics = new LocalPhysics();
    const fps = new FPS({ physics });
    expect(fps.physics).toBe(physics);
    expect(fps.world).toBe(physics.world);
    const [ground, box] = [floor(), crate()];
    fps.add(ground);
    fps.add(box);
    expect(rayDown(physics)?.entityId).toBe(box.id);
    const landed = vi.fn();
    fps.registerCollisionCallback(ground, box, landed);

    const el = start(fps);
    await expect.poll(() => box.three.position.y, { timeout: 5000 }).toBeLessThan(1.2);
    await expect.poll(() => landed.mock.calls.length, { timeout: 5000 }).toBeGreaterThan(0);

    disposeGame(el);
    expect(rayDown(physics)).toBeNull(); // the game's bodies are out
    const after = crate(); // and the world is still the owner's to use
    physics.add(after);
    physics.step(0.5, 30, 1 / 60);
    expect(after.position.y).toBeLessThan(3);
    physics.remove(after);
    after.dispose();
    physics.dispose();
  });

  it('two games each step their own world, and one disposed leaves the other running', async () => {
    const [a, b] = [new FPS(), new FPS()];
    const [ground, crateA, crateB] = [floor(), crate(5), crate(5)];
    a.add(ground);
    a.add(crateA);
    b.add(crateB); // over the spot where a's floor is, in a world without it
    const elA = start(a);
    start(b);

    await expect.poll(() => crateA.three.position.y, { timeout: 5000 }).toBeLessThan(1.2);
    await expect.poll(() => crateB.three.position.y, { timeout: 5000 }).toBeLessThan(-2);

    disposeGame(elA);
    const y = crateB.three.position.y;
    await expect.poll(() => crateB.three.position.y, { timeout: 5000 }).toBeLessThan(y - 2);
  });

  it('a physics serves one game at a time, and an entity one world', () => {
    const physics = new LocalPhysics();
    const a = new FPS({ physics });
    expect(() => new FPS({ physics })).toThrow(/already stepped by another FPS/);

    const b = new FPS();
    const box = crate(0);
    a.add(box);
    expect(() => b.add(box)).toThrow(/another world/);
    expect(b.entities[box.id]).toBeUndefined();
    expect(() => b.remove(box)).toThrow(/another world/);
    expect(rayDown(physics)?.entityId).toBe(box.id); // not freed by b

    a.dispose();
    const c = new FPS({ physics }); // free again once a is gone
    c.dispose();
    b.dispose();
    physics.dispose();
  });
});
