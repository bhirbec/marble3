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

describe('CharacterController with a stepHeight', () => {
  // A floor with its top at 0.5, and a ledge `rise` higher from x = 3 on.
  const ledge = (rise: number) => {
    w.add(new Box({ width: 40, height: 1, depth: 40, mass: 0 }));
    w.add(new Box({ width: 10, height: 1, depth: 10, mass: 0, position: new THREE.Vector3(8, rise, 0) }));
  };
  const walkRight = (character: CharacterEntity) => {
    w.step(30);
    character.controller.setWalkDirection(UPHILL);
    w.step(90);
    return character.position;
  };

  it('walks up a ledge no taller than it, without jumping', () => {
    ledge(0.6);
    const character = drop(new CharacterEntity({ stepHeight: 0.7 }), 1.2);
    const at = walkRight(character);
    expect(at.x).toBeGreaterThan(5);
    expect(at.y).toBeCloseTo(1.6, 1); // on the ledge: its top is at 1.1, the centre 0.5 above
    expect(character.controller.grounded).toBe(true);
  });

  it('is stopped by the same ledge without one', () => {
    ledge(0.6);
    const at = walkRight(drop(new CharacterEntity(), 1.2));
    expect(at.x).toBeLessThan(3);
  });

  it('is stopped by a ledge taller than its stepHeight', () => {
    ledge(1.2);
    const at = walkRight(drop(new CharacterEntity({ stepHeight: 0.7 }), 1.2));
    expect(at.x).toBeLessThan(3);
  });

  it('stands still beside a ledge it does not walk into', () => {
    ledge(0.6);
    const character = drop(new CharacterEntity({ stepHeight: 0.7 }), 1.2);
    character.position = new THREE.Vector3(2.4, 1.2, 0);
    w.step(60);
    expect(character.position.y).toBeCloseTo(1, 1);
  });
});
