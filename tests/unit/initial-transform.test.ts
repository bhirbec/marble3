import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import * as bullet from '../../src/bullet';
import { Collectible } from '../../src/collectible';
import { CharacterEntity, type PhysicEntity, StaticMesh } from '../../src/entity';
import { Box, Icosahedron, Sphere, Torus } from '../../src/object';
import { computeClosestCollision } from '../../src/physics';
import { createWorld, type World } from './world';

let w: World;
beforeEach(() => { w = createWorld(); });
afterEach(() => w.dispose());

const scratch = new bullet.btTransform();
const pose = (t: bullet.btTransform) => {
  const o = t.getOrigin();
  const q = t.getRotation();
  return { position: [o.x(), o.y(), o.z()], quaternion: [q.x(), q.y(), q.z(), q.w()] };
};
const motionPose = (e: PhysicEntity) => {
  e.body.getMotionState().getWorldTransform(scratch);
  return pose(scratch);
};
const expectPose = (actual: { position: number[]; quaternion: number[] }, p: THREE.Vector3, q: THREE.Quaternion) => {
  actual.position.forEach((v, i) => expect(v).toBeCloseTo(p.toArray()[i], 5));
  actual.quaternion.forEach((v, i) => expect(v).toBeCloseTo(q.toArray()[i], 5));
};
const pairs = () => w.world.getBroadphase().getOverlappingPairCache().getNumOverlappingPairs();
const down = (x: number, z: number) =>
  computeClosestCollision(w.world, new THREE.Vector3(x, 20, z), new THREE.Vector3(x, -20, z));
// Unit boxes 2 m apart: none touches another.
const spot = (i: number) => new THREE.Vector3((i % 20) * 2, 1, Math.floor(i / 20) * 2);
const N = 200;

describe('initial transform', () => {
  const p = new THREE.Vector3(3, 4, -5);
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 3);

  it.each([
    ['Box', () => new Box({ position: p, quaternion: q })],
    ['Sphere', () => new Sphere({ position: p, quaternion: q })],
    ['Icosahedron', () => new Icosahedron({ position: p, quaternion: q })],
    ['Torus', () => new Torus({ position: p, quaternion: q })],
    ['CharacterEntity', () => new CharacterEntity({ position: p, quaternion: q })],
    ['Collectible', () => new Collectible({ item: 'gem', position: p, quaternion: q })],
    ['StaticMesh', () => new StaticMesh(new THREE.Mesh(new THREE.BoxGeometry()), undefined, { position: p, quaternion: q })],
  ])('%s starts its body, motion state and mesh at the given pose', (_, make) => {
    const e = make();
    expectPose(pose(e.body.getWorldTransform()), p, q);
    expectPose(pose(e.body.getInterpolationWorldTransform()), p, q);
    expectPose(motionPose(e), p, q);
    expect(e.three.position.toArray()).toEqual(p.toArray());
    e.three.quaternion.toArray().forEach((v, i) => expect(v).toBeCloseTo(q.toArray()[i], 6));
    e.dispose();
  });

  it('defaults to the origin, unrotated', () => {
    const box = new Box();
    expectPose(pose(box.body.getWorldTransform()), new THREE.Vector3(), new THREE.Quaternion());
    expectPose(motionPose(box), new THREE.Vector3(), new THREE.Quaternion());
    expect(box.three.position.toArray()).toEqual([0, 0, 0]);
    box.dispose();
  });

  it('a Collectible keeps a random tilt unless given a rotation', () => {
    const gem = new Collectible({ item: 'gem' });
    expect(Math.abs(gem.body.getWorldTransform().getRotation().w())).toBeLessThan(1 - 1e-6);
    gem.dispose();
  });

  it('a body collides at its initial pose', () => {
    // A 10 m bar turned a quarter turn about y lies along z, not x.
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    const bar = w.add(new Box({ width: 10, mass: 0, position: new THREE.Vector3(0, 2, 0), quaternion: turn }));
    expect(down(0, 4)).toMatchObject({ entityId: bar.id, position: { y: 2.5 } });
    expect(down(4, 0)).toBeNull();
  });

  it('a dynamic body falls from its initial position onto a floor', () => {
    w.add(new Box({ width: 10, depth: 10, mass: 0, position: new THREE.Vector3(0, 0, 0) }));
    const crate = w.add(new Box({ position: new THREE.Vector3(0, 3, 0) }));
    w.step(120);
    expect(crate.position.y).toBeCloseTo(1, 1);
    expect(crate.three.position.y).toBeCloseTo(crate.position.y, 5);
  });
});

describe('broadphase pairs at insertion', () => {
  it('separated bodies created at their positions add no pairs', () => {
    for (let i = 0; i < N; i++) w.add(new Box({ position: spot(i) }));
    expect(pairs()).toBe(0);
    w.step();
    expect(pairs()).toBe(0);
  });

  it('separated bodies positioned before add add no pairs', () => {
    for (let i = 0; i < N; i++) {
      const box = new Box();
      box.position = spot(i);
      w.add(box);
    }
    expect(pairs()).toBe(0);
  });

  it('bodies added at the origin and moved afterwards pair with every earlier one until the next step', () => {
    for (let i = 0; i < N; i++) w.add(new Box()).position = spot(i);
    expect(pairs()).toBe((N * (N - 1)) / 2);
    w.step();
    expect(pairs()).toBe(0);
  });

  it('bodies that do overlap still pair and push apart', () => {
    const a = w.add(new Box({ position: new THREE.Vector3(0, 5, 0) }));
    const b = w.add(new Box({ position: new THREE.Vector3(0.5, 5, 0) }));
    expect(pairs()).toBe(1);
    w.step(10);
    expect(b.position.x - a.position.x).toBeGreaterThan(0.9);
  });
});

describe('moving after add', () => {
  it('position still teleports the body, and the motion state follows even on a step with no substep', () => {
    const crate = w.add(new Box({ position: new THREE.Vector3(0, 1, 0) }));
    w.step(10);
    crate.position = new THREE.Vector3(5, 5, 5);
    expect(motionPose(crate).position).toEqual([5, 5, 5]);
    // Less than one fixed step: Bullet only interpolates the motion state from the body.
    w.world.stepSimulation(1 / 240, 2, 1 / 60);
    const [x, y, z] = motionPose(crate).position;
    expect(x).toBeCloseTo(5, 5);
    expect(y).toBeCloseTo(5, 1);
    expect(z).toBeCloseTo(5, 5);
    w.step(30);
    expect(crate.position.y).toBeLessThan(5);
    expect(crate.position.x).toBeCloseTo(5, 5);
    expect(crate.three.position.y).toBeCloseTo(crate.position.y, 5);
  });
});

describe('create and destroy cycles', () => {
  it('leave no collision object or pair behind', () => {
    for (let cycle = 0; cycle < 5; cycle++) {
      const boxes = Array.from({ length: N }, (_, i) => w.add(new Box({ position: spot(i) })));
      w.step();
      expect(w.world.getNumCollisionObjects()).toBe(N);
      boxes.forEach(w.remove);
      expect(w.world.getNumCollisionObjects()).toBe(0);
      expect(pairs()).toBe(0);
    }
  });
});

describe('Sphere spin', () => {
  it('a spinning sphere in flight keeps its spin axis exactly: no gyroscopic rounding on the other axes', () => {
    const ball = w.add(new Sphere({ radius: 0.12, mass: 0.046, position: new THREE.Vector3(0, 50, 0) }));
    const spin = new bullet.btVector3(4, 0, 75);
    ball.body.setAngularVelocity(spin);
    bullet.destroy(spin);
    w.step(240, 1 / 240);
    const after = ball.body.getAngularVelocity();
    expect(after.y()).toBe(0);
    expect(after.z()).toBeCloseTo(75 * 0.8, 3); // PhysicEntity damps spin by 0.2 per second
  });
});
