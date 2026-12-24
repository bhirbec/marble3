import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { InstancedBatch, type PoseSource } from '../../src/entity';
import { Box, Sphere } from '../../src/object';
import { computeClosestCollision } from '../../src/physics';
import { countBodies, createWorld, type World } from './world';

let w: World;
beforeEach(() => { w = createWorld(); });
afterEach(() => w.dispose());

// A source a test moves by hand: what a room's client does with a server's snapshots.
const remote = (x = 0, y = 0, z = 0) => {
  const state = { position: new THREE.Vector3(x, y, z), quaternion: new THREE.Quaternion(), ready: true };
  const source: PoseSource = {
    read(position, quaternion) {
      if (!state.ready) return false;
      position.copy(state.position);
      quaternion.copy(state.quaternion);
      return true;
    },
  };
  return { state, source };
};

describe('PhysicEntity pose source', () => {
  it('without one, the mesh follows the local simulation as before', () => {
    const counts = countBodies(w.world);
    w.add(new Box({ width: 20, height: 1, depth: 20, mass: 0, position: { x: 0, y: -0.5, z: 0 } }));
    const ball = w.add(new Sphere({ radius: 0.5, position: { x: 0, y: 3, z: 0 } }));
    expect(ball.pose).toBeUndefined();
    expect(counts.live).toBe(2);
    w.step(240);
    expect(ball.three.position.y).toBeCloseTo(0.5, 1);
    expect(ball.three.position.y).toBeCloseTo(ball.position.y, 5);
  });

  it('with one, the mesh follows the source and the local world never simulates the body', () => {
    const counts = countBodies(w.world);
    const { state, source } = remote(1, 3, 2);
    const ball = w.add(new Sphere({ radius: 0.5, position: { x: 1, y: 3, z: 2 }, pose: source }));
    expect(counts.added).toBe(0);

    // Gravity has nothing to pull: sixty steps on, the mesh is where the source says.
    w.step(60);
    expect(ball.three.position.toArray()).toEqual([1, 3, 2]);
    expect(computeClosestCollision(w.world, new THREE.Vector3(1, 20, 2), new THREE.Vector3(1, -20, 2))).toBeNull();

    state.position.set(4, 0.5, -1);
    state.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    w.step();
    expect(ball.three.position.toArray()).toEqual([4, 0.5, -1]);
    expect(ball.three.quaternion.y).toBeCloseTo(Math.SQRT1_2, 6);

    w.remove(ball);
    expect(counts.live).toBe(0);
  });

  it('keeps the last pose while the source has none to give', () => {
    const { state, source } = remote(2, 2, 2);
    const box = w.add(new Box({ pose: source }));
    w.step();
    state.ready = false;
    state.position.set(9, 9, 9);
    w.step();
    expect(box.three.position.toArray()).toEqual([2, 2, 2]);
  });

  it('a local and a remote body share one world without touching', () => {
    w.add(new Box({ width: 20, height: 1, depth: 20, mass: 0, position: { x: 0, y: -0.5, z: 0 } }));
    const { source } = remote(0, 0.5, 0);
    w.add(new Box({ pose: source }));
    // Dropped on the remote box's place, the local one falls through to the floor.
    const local = w.add(new Box({ position: { x: 0, y: 3, z: 0 } }));
    w.step(240);
    expect(local.three.position.y).toBeCloseTo(0.5, 1);
  });

  it('moves a batch instance too', () => {
    const batch = new InstancedBatch({ geometry: new THREE.SphereGeometry(0.5), material: new THREE.MeshBasicMaterial(), capacity: 4 });
    w.add(batch);
    const { state, source } = remote(0, 1, 0);
    const ball = w.add(new Sphere({ radius: 0.5, batch, pose: source }));
    state.position.set(5, 1, 5);
    w.step();
    expect(ball.instance!.getPosition(new THREE.Vector3()).toArray()).toEqual([5, 1, 5]);
  });
});
