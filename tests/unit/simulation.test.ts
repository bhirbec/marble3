import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

import * as bullet from '../../src/bullet';
import { PhysicEntity, Simulation, compoundShape, convexHullShape, planeShape } from '../../src/simulation';

const cube = (half: number, at: [number, number, number] = [0, 0, 0]) =>
  [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].flatMap((z) => [at[0] + x * half, at[1] + y * half, at[2] + z * half])));

let sim: Simulation | undefined;
afterEach(() => sim?.dispose());

describe('Simulation', () => {
  it('steps whole fixed steps, at most maxSteps a call, and keeps the rest owed', () => {
    sim = new Simulation({ gravity: { x: 0, y: 0, z: 0 }, timeStep: 1 / 1000, maxSteps: 40 });
    const before = vi.fn();
    sim.beforeStep = before;
    expect(sim.advance(0.0025)).toBe(2);
    expect(sim.advance(0.0005)).toBe(1);
    // Taken from what is owed, 1 ms at a time, the 40th can fall short by a rounding.
    const capped = sim.advance(1);
    expect(capped).toBeGreaterThanOrEqual(39);
    expect(capped).toBeLessThanOrEqual(40);
    expect(before).toHaveBeenCalledTimes(3 + capped);
    expect(sim.time).toBeCloseTo((3 + capped) / 1000, 12);
  });

  it('turns a body by the inertia it is given, not the shape\'s estimate', () => {
    sim = new Simulation({ gravity: { x: 0, y: 0, z: 0 }, timeStep: 1 / 1000, maxSteps: 1000 });
    const body = sim.add(new PhysicEntity({ shape: convexHullShape(cube(1)), mass: 2, inertia: { x: 1, y: 1, z: 4 }, damping: [0, 0], sleeps: false }));
    const torque = new THREE.Vector3(0, 0, 8);
    sim.beforeStep = () => body.applyTorque(torque);
    const steps = sim.advance(0.5);
    // ω = τ / I × t.
    expect(body.angularVelocity.z).toBeCloseTo((8 / 4) * (steps / 1000), 4);
    expect(body.linearVelocity.length()).toBe(0);
  });

  it('pushes a body at its centre of mass', () => {
    sim = new Simulation({ gravity: { x: 0, y: 0, z: 0 }, timeStep: 1 / 1000, maxSteps: 1000 });
    const body = sim.add(new PhysicEntity({ shape: convexHullShape(cube(1)), mass: 2, damping: [0, 0], sleeps: false }));
    sim.beforeStep = () => body.applyCentralForce({ x: 4, y: 0, z: 0 });
    const steps = sim.advance(1);
    expect(body.linearVelocity.x).toBeCloseTo((4 / 2) * (steps / 1000), 4);
    expect(body.angularVelocity.length()).toBe(0);
  });

  it('holds a body on a world hinge: it turns about the axis and its pivot stays', () => {
    sim = new Simulation({ gravity: { x: 0, y: 0, z: 0 }, timeStep: 1 / 1000, maxSteps: 1000, solverIterations: 30 });
    const body = sim.add(new PhysicEntity({ shape: convexHullShape(cube(1)), mass: 1, inertia: { x: 1, y: 1, z: 1 }, position: { x: 5, y: 0, z: 0 }, damping: [0, 0], sleeps: false }));
    sim.hinge({ body, pivot: { x: 0, y: 0, z: 0 }, axis: { x: 0, y: 0, z: 1 } });
    sim.beforeStep = () => body.applyTorque({ x: 3, y: 3, z: 1 });
    sim.advance(1);
    const w = body.angularVelocity;
    expect(Math.hypot(w.x, w.y)).toBeLessThan(1e-3);
    expect(w.z).toBeGreaterThan(0.5);
    expect(body.position.distanceTo(new THREE.Vector3(5, 0, 0))).toBeLessThan(1e-3);
  });

  it('collides a compound by its children where their transforms put them', () => {
    sim = new Simulation({ gravity: { x: 0, y: 0, z: -10 }, timeStep: 1 / 240, maxSteps: 2400 });
    sim.add(new PhysicEntity({ shape: planeShape({ x: 0, y: 0, z: 1 }), mass: 0 }));
    // Two unit cubes 4 apart along x, the compound's origin between them, held level.
    const shape = compoundShape([
      { shape: convexHullShape(cube(0.5)), position: { x: -2, y: 0, z: 0 } },
      { shape: convexHullShape(cube(0.5)), position: { x: 2, y: 0, z: 0 }, quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 4) },
    ]);
    const body = sim.add(new PhysicEntity({ shape, mass: 1, margin: 0, position: { x: 0, y: 0, z: 3 }, inertia: { x: 1e6, y: 1e6, z: 1e6 } }));
    sim.advance(10);
    // Nothing under the origin: it rests on the children, half a cube above the plane.
    expect(body.position.z).toBeCloseTo(0.5, 1);
    expect(shape.getNumChildShapes()).toBe(2);
  });

  it('keeps only the hull\'s corners when asked to optimize', () => {
    const inner = [...cube(1), 0, 0, 0, 0.5, 0.5, 0.5];
    const plain = convexHullShape(inner);
    const optimized = convexHullShape(inner, { optimize: true });
    expect(plain.getNumPoints()).toBe(10);
    expect(optimized.getNumPoints()).toBe(8);
    bullet.destroy(plain);
    bullet.destroy(optimized);
  });

  it('runs the same twice from the same start', () => {
    const run = () => {
      const s = new Simulation({ gravity: { x: 0, y: 0, z: -9.81 }, timeStep: 1 / 1000, maxSteps: 1000 });
      s.add(new PhysicEntity({ shape: planeShape({ x: 0, y: 0, z: 1 }), mass: 0 }));
      const body = s.add(new PhysicEntity({ shape: convexHullShape(cube(0.5)), mass: 1, position: { x: 0, y: 0, z: 2 }, quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 1, 0).normalize(), 0.7) }));
      s.advance(1);
      const out = [...body.position.toArray(), ...body.quaternion.toArray(), s.contacts().deepest];
      s.dispose();
      return out;
    };
    expect(run()).toEqual(run());
  });

  it('frees its bodies, their hinges and a compound\'s children: a thousand worlds leave the heap as it was', () => {
    const world = () => {
      const s = new Simulation({ timeStep: 1 / 1000 });
      // 2000 points a hull, about 32 kB of Bullet's heap each, which a leak would grow by 64 MB.
      const points = Array.from({ length: 6000 }, (_, i) => Math.sin(i * 12.9898) * 2);
      const a = s.add(new PhysicEntity({ shape: compoundShape([{ shape: convexHullShape(points) }, { shape: convexHullShape(points), position: { x: 1, y: 0, z: 0 } }]), mass: 1 }));
      const b = s.add(new PhysicEntity({ shape: convexHullShape(points), mass: 1, position: { x: 5, y: 0, z: 0 } }));
      s.hinge({ body: a, pivot: { x: 2.5, y: 0, z: 0 }, axis: { x: 0, y: 0, z: 1 } }, { body: b, pivot: { x: -2.5, y: 0, z: 0 }, axis: { x: 0, y: 0, z: 1 } });
      s.advance(0.002);
      s.dispose();
      s.dispose();
    };
    world();
    const heap = bullet.HEAP8.length;
    for (let i = 0; i < 1000; i++) world();
    expect(bullet.HEAP8.length).toBe(heap);
  });
});
