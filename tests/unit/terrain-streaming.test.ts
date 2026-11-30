import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CharacterEntity, GraphicEntity } from '../../src/entity';
import { Box } from '../../src/object';
import { computeClosestCollision } from '../../src/physics';
import { VoxelTerrain } from '../../src/terrain/voxels';
import { countBodies, createWorld, type World } from './world';

const NOISE = { seed: 7, scale: 100, magnitude: 20, offset: 1 };

let w: World;
let terrain: VoxelTerrain;
let bodies: ReturnType<typeof countBodies>;
beforeEach(() => {
  w = createWorld();
  terrain = new VoxelTerrain(32, undefined, NOISE, 'streamed');
  terrain.generate();
  w.add(terrain);
  bodies = countBodies(w.world);
});
afterEach(() => w.dispose());

/** Where a ray dropped from just under `y` at the middle of column (x, z) lands, if anywhere. */
const groundUnder = (x: number, z: number, y = 100) =>
  computeClosestCollision(w.world, new THREE.Vector3(x + 0.5, y, z + 0.5), new THREE.Vector3(x + 0.5, -5, z + 0.5))?.position.y;

const crateOver = (x: number, z: number) => {
  const crate = new Box({ mass: 1 });
  crate.position = new THREE.Vector3(x + 0.5, 60, z + 0.5);
  w.add(crate);
  bodies.live = bodies.added = 0; // from here on, the terrain's own bodies only
  return crate;
};

describe('VoxelTerrain streaming', () => {
  it('has no collision of its own until something that can move is near', () => {
    w.add(new Box({ mass: 0 }));
    w.add(new GraphicEntity());
    bodies.live = 0;
    terrain.update(0, w.engine);
    expect(bodies.live).toBe(0);
    expect(groundUnder(10, 12)).toBeUndefined();
  });

  it('puts ground under a moving body, at the height of each column', () => {
    crateOver(10, 12);
    terrain.update(0, w.engine);
    expect(bodies.live).toBeGreaterThan(0);
    for (const [x, z] of [[10, 12], [7, 9], [13, 15]]) expect(groundUnder(x, z, 59)).toBe(terrain.heightMap[x][z]);
  });

  it('rebuilds only when the body changes cell, and frees the ground it left behind', () => {
    const crate = crateOver(10, 12);
    terrain.update(0, w.engine);
    const first = bodies.added;
    terrain.update(0, w.engine);
    expect(bodies.added).toBe(first);

    crate.position = new THREE.Vector3(24.5, 60, 24.5);
    terrain.update(0, w.engine);
    expect(bodies.added).toBeGreaterThan(first);
    expect(bodies.live).toBe(bodies.added - first);
    expect(groundUnder(10, 12, 59)).toBeUndefined();
    expect(groundUnder(24, 24, 59)).toBe(terrain.heightMap[24][24]);
  });

  it("draws exactly the bodies it materialized in 'streamed' mode", () => {
    crateOver(10, 12);
    terrain.update(0, w.engine);
    expect(terrain.three.children.length).toBe(bodies.live);
  });

  it('frees every body it materialized when it leaves the world', () => {
    crateOver(10, 12);
    terrain.update(0, w.engine);
    w.remove(terrain);
    expect(bodies.live).toBe(0);
  });

  it('a character dropped on it comes to stand on the column below', () => {
    const top = terrain.heightMap[10][12];
    const character = new CharacterEntity();
    character.position = new THREE.Vector3(10.5, top + 3, 12.5);
    w.add(character);
    w.step(180);
    expect(character.controller.grounded).toBe(true);
    expect(character.position.y - top).toBeCloseTo(0.5, 1);
  });
});
