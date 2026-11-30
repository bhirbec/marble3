import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { VoxelTerrain } from '../../src/terrain/voxels';

const NOISE = { seed: 7, scale: 100, magnitude: 20, offset: 1 };

describe('VoxelTerrain height map', () => {
  it('is deterministic for a fixed seed', () => {
    const a = new VoxelTerrain(16, undefined, NOISE);
    const b = new VoxelTerrain(16, undefined, NOISE);
    a.generate();
    b.generate();
    expect(a.heightMap).toEqual(b.heightMap);
    a.dispose();
    b.dispose();
  });

  it('changes with the seed', () => {
    const a = new VoxelTerrain(16, undefined, NOISE);
    const b = new VoxelTerrain(16, undefined, { ...NOISE, seed: 8 });
    a.generate();
    b.generate();
    expect(a.heightMap).not.toEqual(b.heightMap);
    a.dispose();
    b.dispose();
  });

  it('covers width × width columns of non-negative heights', () => {
    const t = new VoxelTerrain(16, undefined, NOISE);
    t.generate();
    expect(t.heightMap.length).toBe(16);
    expect(t.heightMap.every((row) => row.length === 16 && row.every((h) => h >= 0))).toBe(true);
    t.dispose();
  });
});

describe('VoxelTerrain meshes', () => {
  it("renderMode 'full' materializes instanced meshes on generate()", () => {
    const t = new VoxelTerrain(16, undefined, NOISE, 'full');
    t.generate();
    const instanced = t.three.children.filter((c) => c instanceof THREE.InstancedMesh);
    expect(instanced.length).toBeGreaterThan(0);
    t.dispose();
  });

  it("renderMode 'streamed' renders nothing up front", () => {
    const t = new VoxelTerrain(16, undefined, NOISE, 'streamed');
    t.generate();
    expect(t.three.children.filter((c) => c instanceof THREE.InstancedMesh).length).toBe(0);
    t.dispose();
  });

  it('draws only the blocks with a face showing, fewer than every block of every column', () => {
    const t = new VoxelTerrain(16, undefined, NOISE, 'full');
    t.generate();
    const instances = t.three.children
      .filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh)
      .reduce((n, m) => n + m.count, 0);
    const totalBlocks = t.heightMap.flat().reduce((n, h) => n + Math.max(1, h), 0);
    expect(instances).toBeGreaterThan(0);
    expect(instances).toBeLessThan(totalBlocks); // buried blocks are skipped
    t.dispose();
  });
});
