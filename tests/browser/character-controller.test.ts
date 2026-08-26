import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CreatePhysics, type Physics } from '../../src/physics';
import { Box } from '../../src/object';
import { CharacterEntity } from '../../src/entity';

/* Steps world + controller together the way FPS.update does, without needing a renderer. */
const settle = (physics: Physics, character: CharacterEntity, steps: number) => {
  for (let i = 0; i < steps; i++) {
    character.controller.update(physics.world, 1 / 60);
    physics.world.stepSimulation(1 / 60, 2, 1 / 60);
  }
};

let physics: Physics;
let floor: Box;
let character: CharacterEntity;
beforeEach(() => {
  physics = CreatePhysics();
  floor = new Box({ width: 40, height: 1, depth: 40, mass: 0 });
  floor.registerPhysics(physics.world);
  character = new CharacterEntity();
  character.position = new THREE.Vector3(0, 3, 0);
  character.registerPhysics(physics.world);
});
afterEach(() => {
  character.unregisterPhysics(physics.world);
  character.dispose();
  floor.unregisterPhysics(physics.world);
  floor.dispose();
  physics.dispose();
});

describe('CharacterController', () => {
  it('lands on the floor and reports grounded', () => {
    settle(physics, character, 240);
    expect(character.controller.grounded).toBe(true);
    // floor top 0.5 + default sphere radius 0.5 → rest center ≈ 1
    const y = character.body.getWorldTransform().getOrigin().y();
    expect(y).toBeGreaterThan(0.8);
    expect(y).toBeLessThan(1.3);
  });

  it('walks in the direction it is given', () => {
    settle(physics, character, 240);
    character.controller.setWalkDirection(new THREE.Vector3(1, 0, 0));
    settle(physics, character, 60);
    const o = character.body.getWorldTransform().getOrigin();
    expect(o.x()).toBeGreaterThan(2); // ~6 units/s for 1s, minus ramp-up
    expect(Math.abs(o.z())).toBeLessThan(0.5);
  });

  it('jump lifts it off the ground, then it lands again', () => {
    settle(physics, character, 240);
    const restY = character.body.getWorldTransform().getOrigin().y();
    character.controller.jump();
    settle(physics, character, 20);
    expect(character.body.getWorldTransform().getOrigin().y()).toBeGreaterThan(restY + 0.5);
    expect(character.controller.grounded).toBe(false);
    settle(physics, character, 300);
    expect(character.controller.grounded).toBe(true);
  });

  it('a jump requested mid-air is dropped, not queued', () => {
    settle(physics, character, 240);
    character.controller.jump();
    settle(physics, character, 10); // airborne now
    character.controller.jump(); // must not double-jump
    let peak = 0;
    for (let i = 0; i < 300; i++) {
      character.controller.update(physics.world, 1 / 60);
      physics.world.stepSimulation(1 / 60, 2, 1 / 60);
      peak = Math.max(peak, character.body.getWorldTransform().getOrigin().y());
    }
    // Default jumpSpeed 6 with gravity 10 peaks around rest + 1.8; a honoured double jump
    // from near the peak would exceed this comfortably.
    expect(peak).toBeLessThan(3.4);
    expect(character.controller.grounded).toBe(true);
  });
});
