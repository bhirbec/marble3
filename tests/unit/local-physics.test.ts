import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

import * as bullet from '../../src/bullet';
import { GraphicEntity } from '../../src/entity';
import { Box } from '../../src/object';
import { LocalPhysics, computeClosestCollision } from '../../src/physics';

const floor = () => new Box({ width: 20, height: 1, depth: 20, mass: 0 });
const crate = (x = 0, y = 3) => new Box({ position: new THREE.Vector3(x, y, 0) });
const steps = (physics: LocalPhysics, n: number) => {
  for (let i = 0; i < n; i++) {
    physics.step(1 / 60, 2, 1 / 60);
    physics.dispatchContacts();
  }
};
const rayDown = (physics: LocalPhysics, x = 0) =>
  computeClosestCollision(physics.world, new THREE.Vector3(x, 10, 0), new THREE.Vector3(x, -5, 0));
const empty = (physics: LocalPhysics, entities: Box[]) => {
  for (const e of entities) { physics.remove(e); e.dispose(); }
  physics.dispose();
};

describe('LocalPhysics side by side', () => {
  it('is a world of its own: bodies, forces and contacts in one leave the other alone', () => {
    const [a, b] = [new LocalPhysics(), new LocalPhysics()];
    const [floorA, crateA, crateB] = [floor(), crate(), crate()];
    a.add(floorA);
    a.add(crateA);
    b.add(crateB); // where floorA is, in a world without it
    const landedA = vi.fn();
    const crossWorld = vi.fn();
    a.onContact(floorA, crateA, landedA);
    b.onContact(floorA, crateB, crossWorld);

    for (let i = 0; i < 90; i++) { steps(a, 1); steps(b, 1); }
    expect(crateA.position.y).toBeCloseTo(1, 0); // resting on floorA
    expect(crateB.position.y).toBeLessThan(-5); // fell through, nothing under it
    expect(landedA).toHaveBeenCalled();
    expect(crossWorld).not.toHaveBeenCalled();
    expect(rayDown(a)?.entityId).toBe(crateA.id);
    expect(rayDown(b)).toBeNull();

    const push = new bullet.btVector3(5, 0, 0);
    crateA.body.applyCentralImpulse(push);
    bullet.destroy(push);
    for (let i = 0; i < 30; i++) { steps(a, 1); steps(b, 1); }
    expect(crateA.position.x).toBeGreaterThan(0.5);
    expect(crateB.position.x).toBe(0);

    empty(a, [floorA, crateA]);
    empty(b, [crateB]);
  });

  it('steps, removes and disposes one without the other noticing', () => {
    const [a, b] = [new LocalPhysics(), new LocalPhysics()];
    const [floorA, crateA, floorB, crateB] = [floor(), crate(0, 5), floor(), crate(0, 5)];
    [floorA, crateA].forEach((e) => a.add(e));
    [floorB, crateB].forEach((e) => b.add(e));

    steps(a, 30);
    expect(crateA.position.y).toBeLessThan(5);
    expect(crateB.position.y).toBe(5); // b was not stepped

    a.remove(crateA);
    expect(rayDown(a)?.entityId).toBe(floorA.id);
    expect(rayDown(b)?.entityId).toBe(crateB.id);
    crateA.dispose();
    empty(a, [floorA]);
    expect(() => a.world).toThrow(/disposed/);

    steps(b, 120);
    expect(crateB.position.y).toBeCloseTo(1, 0);
    const late = crate(3, 3);
    b.add(late);
    steps(b, 120);
    expect(late.position.y).toBeCloseTo(1, 0);
    empty(b, [floorB, crateB, late]);
  });
});

describe('LocalPhysics membership', () => {
  it('holds an entity in one world at a time, and rejects reaching it from another', () => {
    const [a, b] = [new LocalPhysics(), new LocalPhysics()];
    const box = crate(0, 0);
    a.add(box);
    expect(() => b.add(box)).toThrow(/another world/);
    expect(() => a.add(box)).toThrow(/this world/);
    expect(() => b.remove(box)).toThrow(/another world/);
    expect(rayDown(a)?.entityId).toBe(box.id); // still in a, once
    expect(rayDown(b)).toBeNull();

    a.remove(box);
    a.remove(box); // in no world now: nothing to do
    expect(rayDown(a)).toBeNull();
    b.add(box);
    expect(rayDown(b)?.entityId).toBe(box.id);
    empty(b, [box]);
    a.dispose();
  });

  it('frees its world once, and not while an entity is in it', () => {
    const physics = new LocalPhysics();
    const box = crate();
    const sky = new GraphicEntity(); // no bodies: never in the world
    physics.add(box);
    physics.add(sky);
    expect(() => physics.dispose()).toThrow(/1 entities are still in the world/);
    steps(physics, 1); // still usable

    physics.remove(box);
    physics.dispose();
    physics.dispose();
    expect(() => physics.world).toThrow(/disposed/);
    expect(() => physics.step(1 / 60, 2, 1 / 60)).toThrow(/disposed/);
    expect(() => physics.add(box)).toThrow(/disposed/);
    box.dispose();
    sky.dispose();
  });
});
