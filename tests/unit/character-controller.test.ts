import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CharacterEntity, StaticMesh } from '../../src/entity';
import { Box } from '../../src/object';
import { GRAVITY } from '../../src/physics';
import { createWorld, type World } from './world';

/** A 40 m square through the origin, rising towards +x at `degrees`. */
const ramp = (degrees: number) => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2));
  mesh.rotation.z = THREE.MathUtils.degToRad(degrees);
  return new StaticMesh(mesh);
};

const UPHILL = new THREE.Vector3(1, 0, 0);

let w: World;
beforeEach(() => { w = createWorld(); });
afterEach(() => w.dispose());

const drop = (character: CharacterEntity, y: number) => {
  character.position = new THREE.Vector3(0, y, 0);
  return w.add(character);
};

describe('CharacterController on flat ground', () => {
  beforeEach(() => { w.add(new Box({ width: 40, height: 1, depth: 40, mass: 0 })); });

  it('moves at walkSpeed scaled by the length of the direction it is given', () => {
    const character = drop(new CharacterEntity({ walkSpeed: 4 }), 1.2);
    w.step(60);
    character.controller.setWalkDirection(new THREE.Vector3(0.5, 0, 0));
    w.step(60);
    expect(character.position.x).toBeGreaterThan(1.8);
    expect(character.position.x).toBeLessThan(2.1);
  });

  it('reset() forgets the fall speed built up so far', () => {
    const character = drop(new CharacterEntity(), 200);
    w.step(60);
    expect(character.body.getLinearVelocity().y()).toBeLessThan(-9);
    character.controller.reset();
    w.step(1);
    expect(character.body.getLinearVelocity().y()).toBeCloseTo(-GRAVITY / 60, 3);
  });
});

describe('CharacterController on a slope', () => {
  it('walks up one it can stand on, parallel to the ground', () => {
    w.add(ramp(20));
    const character = drop(new CharacterEntity(), 1.2);
    w.step(30);
    const from = character.position;
    character.controller.setWalkDirection(UPHILL);
    w.step(60);
    const to = character.position;
    expect(character.controller.grounded).toBe(true);
    expect(to.x - from.x).toBeGreaterThan(4);
    expect((to.y - from.y) / (to.x - from.x)).toBeCloseTo(Math.tan(THREE.MathUtils.degToRad(20)), 1);
  });

  it('cannot climb one steeper than it can stand on: it slides back down', () => {
    w.add(ramp(50));
    const character = drop(new CharacterEntity(), 1.2);
    character.controller.setWalkDirection(UPHILL);
    w.step(120);
    expect(character.controller.grounded).toBe(false);
    expect(character.position.x).toBeLessThan(-2);
  });
});
