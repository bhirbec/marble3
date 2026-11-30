import * as THREE from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import type { VoxelTerrain } from 'wasmotion/terrain/voxels';
import { loadTexture } from 'wasmotion/texture';

/* Maomi's block world materials (app/src/games/minecraft/materials.tsx): grass over dirt, with
   stone, coal and iron wherever 3D simplex noise rises above a resource's scarcity, the first
   resource that does winning. The six tiles in ./assets/blocks are Maomi's own, drawn by its
   gen-block-textures script. A function, so each mount owns (and frees) its textures and noise. */

const tiles = import.meta.glob<string>('./assets/blocks/*.png', { eager: true, query: '?url', import: 'default' });
const tile = (name: string) => loadTexture(tiles[`./assets/blocks/${name}.png`]);

export type Resource = { scale: { x: number; y: number; z: number }; scarcity: number };

export const blockWorld = () => {
  const textures = {
    grass: tile('grass_top'),
    grassSide: tile('grass_side'),
    dirt: tile('dirt'),
    stone: tile('stone'),
    coalOre: tile('coal_ore'),
    ironOre: tile('iron_ore'),
  };
  const lambert = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map });
  const side = lambert(textures.grassSide);
  const types: Record<string, THREE.Material | THREE.Material[]> = {
    // BoxGeometry face order: +x, -x, +y (top), -y, +z, -z.
    grass: [side, side, lambert(textures.grass), lambert(textures.dirt), side, side],
    dirt: lambert(textures.dirt),
    stone: lambert(textures.stone),
    coalOre: lambert(textures.coalOre),
    ironOre: lambert(textures.ironOre),
  };
  const resources: Record<string, Resource> = {
    stone: { scale: { x: 30, y: 30, z: 30 }, scarcity: 0.5 },
    coalOre: { scale: { x: 20, y: 20, z: 20 }, scarcity: 0.5 },
    ironOre: { scale: { x: 10, y: 10, z: 10 }, scarcity: 0.5 },
  };
  const simplex = new SimplexNoise();

  return {
    textures: Object.values(textures),
    resources,
    types,
    getTypeAt(x: number, y: number, z: number, terrain: VoxelTerrain): string {
      // The top block of every column is grass.
      if (y === terrain.heightMap[x][z]) return 'grass';
      for (const [id, r] of Object.entries(resources)) {
        if (simplex.noise3d(x / r.scale.x, y / r.scale.y, z / r.scale.z) > r.scarcity) return id;
      }
      return 'dirt';
    },
  };
};
