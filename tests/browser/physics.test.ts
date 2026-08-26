import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CreatePhysics, GRAVITY, computeClosestCollision, type Physics } from '../../src/physics';
import { Box } from '../../src/object';

let physics: Physics;
let floor: Box;
beforeEach(() => {
  physics = CreatePhysics();
  floor = new Box({ width: 20, height: 1, depth: 20, mass: 0 });
  floor.registerPhysics(physics.world);
});
afterEach(() => {
  floor.unregisterPhysics(physics.world);
  floor.dispose();
  physics.dispose();
});

describe('CreatePhysics', () => {
  it('simulates gravity on a dynamic body', () => {
    const ball = new Box({ mass: 1 });
    ball.position = new THREE.Vector3(0, 10, 0);
    ball.registerPhysics(physics.world);
    for (let i = 0; i < 30; i++) physics.world.stepSimulation(1 / 60, 2, 1 / 60);
    const origin = ball.body.getWorldTransform().getOrigin();
    expect(origin.y()).toBeLessThan(10); // fell
    expect(GRAVITY).toBeGreaterThan(0);
    ball.unregisterPhysics(physics.world);
    ball.dispose();
  });

  it('a dynamic box comes to rest on a static floor', () => {
    const crate = new Box({ mass: 1 });
    crate.position = new THREE.Vector3(0, 5, 0);
    crate.registerPhysics(physics.world);
    for (let i = 0; i < 300; i++) physics.world.stepSimulation(1 / 60, 2, 1 / 60);
    const y = crate.body.getWorldTransform().getOrigin().y();
    // floor top at 0.5, crate half-height 0.5 → rest center ≈ 1 (collision margin adds a hair)
    expect(y).toBeGreaterThan(0.8);
    expect(y).toBeLessThan(1.3);
    crate.unregisterPhysics(physics.world);
    crate.dispose();
  });
});

describe('computeClosestCollision', () => {
  it('reports hit position, upward normal, distance, and the owning entity id', () => {
    const hit = computeClosestCollision(physics.world, new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, -5, 0));
    expect(hit).not.toBeNull();
    expect(hit!.position.y).toBeCloseTo(0.5, 1); // floor top
    expect(hit!.normal.y).toBeCloseTo(1, 1);
    expect(hit!.distance).toBeCloseTo(4.5, 1);
    expect(hit!.entityId).toBe(floor.id);
  });

  it('returns null when the ray misses everything', () => {
    const hit = computeClosestCollision(physics.world, new THREE.Vector3(50, 5, 50), new THREE.Vector3(50, -5, 50));
    expect(hit).toBeNull();
  });
});
