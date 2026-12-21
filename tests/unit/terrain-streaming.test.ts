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

describe('VoxelTerrain as its ground changes', () => {
  /** A ray across the terrain at height `y`, along +x through row `z`, from column `from`. */
  const wallAlong = (from: number, to: number, z: number, y: number) =>
    computeClosestCollision(w.world, new THREE.Vector3(from + 0.5, y, z + 0.5), new THREE.Vector3(to + 0.5, y, z + 0.5))?.position.x;

  it('collides down the whole face of a column that stands over its neighbours', () => {
    for (let x = 6; x <= 16; x++) for (let z = 8; z <= 16; z++) terrain.setHeight(x, z, 10);
    terrain.setHeight(12, 12, 16);
    crateOver(12, 12);
    terrain.update(0, w.engine);
    // A slab only at the top (15 to 16) would let a ray at 11 through.
    expect(wallAlong(8, 14, 12, 11)).toBeCloseTo(12, 5);
  });

  it('rebuilds the ground under a body when a column it stands near is dug', () => {
    crateOver(10, 12);
    terrain.update(0, w.engine);
    const top = terrain.heightMap[10][12];
    terrain.lower(10, 12, 3);
    expect(terrain.heightMap[10][12]).toBe(top - 3);
    terrain.update(0, w.engine);
    expect(groundUnder(10, 12, 59)).toBe(top - 3);
  });

  it('leaves the ground of bodies far from a dug column alone', () => {
    crateOver(4, 4);
    terrain.update(0, w.engine);
    const added = bodies.added;
    terrain.lower(28, 28, 2);
    terrain.update(0, w.engine);
    expect(bodies.added).toBe(added);
  });

  it('never digs below 0 or outside the map', () => {
    terrain.setHeight(3, 3, -4);
    expect(terrain.heightMap[3][3]).toBe(0);
    expect(() => terrain.lower(-1, 40, 1)).not.toThrow();
  });

  it('frees the ground of a body that has left the world', () => {
    const crate = crateOver(10, 12);
    terrain.update(0, w.engine);
    expect(groundUnder(10, 12, 59)).toBeDefined();
    w.remove(crate);
    terrain.update(0, w.engine);
    expect(groundUnder(10, 12, 59)).toBeUndefined();
  });

  it("streams a body's own streamRadius when it has one", () => {
    const crate = crateOver(10, 12) as Box & { streamRadius?: number };
    crate.streamRadius = 1;
    terrain.update(0, w.engine);
    expect(groundUnder(10, 12, 59)).toBe(terrain.heightMap[10][12]);
    expect(groundUnder(10, 16, 59)).toBeUndefined();
  });
});

describe('VoxelTerrain ground shared between bodies', () => {
  it('builds one set of ground for bodies standing together, not one each', () => {
    crateOver(10, 12);
    terrain.update(0, w.engine);
    const one = bodies.live;
    // Stacked over the same column: their windows touch the same tiles.
    for (const y of [64, 68, 72]) {
      const crate = new Box({ mass: 1 });
      crate.position = new THREE.Vector3(10.5, y, 12.5);
      w.add(crate);
      bodies.live--; // the crate's own body
    }
    terrain.update(0, w.engine);
    expect(bodies.live).toBe(one);
  });

  it('keeps a shared tile while one of its bodies is still on it', () => {
    const a = crateOver(10, 12);
    const b = new Box({ mass: 1 });
    b.position = new THREE.Vector3(11.5, 60, 12.5);
    w.add(b);
    terrain.update(0, w.engine);
    w.remove(a);
    terrain.update(0, w.engine);
    expect(groundUnder(11, 12, 59)).toBe(terrain.heightMap[11][12]);
  });

  it('rebuilds only the tiles a dug column is in or borders', () => {
    crateOver(12, 12);
    terrain.update(0, w.engine);
    const added = bodies.added;
    terrain.lower(12, 12, 1); // inside one 8 × 8 tile, away from its edges
    terrain.update(0, w.engine);
    const rebuilt = bodies.added - added;
    expect(rebuilt).toBeGreaterThan(0);
    expect(rebuilt).toBeLessThan(added);
  });
});

describe('VoxelTerrain at the edges of its map', () => {
  it('gives a body off the map no ground and does not fail', () => {
    for (const [x, z] of [[-30, 10], [10, -30], [40, 40], [-9, -9], [31 + 6, 5]]) {
      const crate = crateOver(x, z);
      expect(() => terrain.update(0, w.engine)).not.toThrow();
      w.remove(crate);
    }
    terrain.update(0, w.engine);
    expect(bodies.live).toBe(-1);
  });

  it('gives a body over the corner of the map the columns that are there', () => {
    crateOver(31, 31);
    terrain.update(0, w.engine);
    expect(groundUnder(31, 31, 59)).toBeCloseTo(terrain.heightMap[31][31], 1);
    expect(groundUnder(28, 30, 59)).toBeCloseTo(terrain.heightMap[28][30], 1);
  });

  it('ignores a body whose position is not a number', () => {
    const crate = crateOver(10, 12);
    crate.position = new THREE.Vector3(NaN, NaN, NaN);
    expect(() => terrain.update(0, w.engine)).not.toThrow();
    expect(groundUnder(10, 12, 59)).toBeUndefined();
  });

  it('digging past the map is ignored, at the map edge rebuilds what stands there', () => {
    crateOver(31, 0);
    terrain.update(0, w.engine);
    expect(() => { terrain.lower(32, 0, 1); terrain.lower(-1, 0, 1); terrain.setHeight(0, 32, 3); }).not.toThrow();
    const top = terrain.heightMap[31][0];
    terrain.lower(31, 0, 2);
    terrain.update(0, w.engine);
    expect(groundUnder(31, 0, 59)).toBeCloseTo(Math.max(0, top - 2), 1);
  });
});
