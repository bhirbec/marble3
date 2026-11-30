import * as THREE from 'three';

import { FPS } from 'wasmotion';
import { LookAtCursor } from 'wasmotion/cursor';
import { defaultLights } from 'wasmotion/lights';
import type { Player } from 'wasmotion/player';
import { VoxelTerrain } from 'wasmotion/terrain/voxels';

import { playerAtCamera, type MountExample } from '../example';
import { blockWorld } from './materials';
import { terrainPanel } from './panel';

/* Maomi's block world (app/src/games/minecraft at bhirbec/maomi 00482fb), standalone: a 100-block
   field of steep simplex terrain under a pale blue sky, grass-topped columns over dirt with stone,
   coal and iron showing in the cliffs. Play to walk it and reshape it from the Terrain panel.
   Maomi's ⌂ gate and world menu are left out. */

// Maomi's own noise (scale 10, magnitude 198, offset 25) piles 270,000 visible blocks into peaks
// 210 high, past the 20,000 per block type VoxelTerrain allocates: most of the world is dropped
// and the frame stalls. Same scale, a lower swing: about 30,000 blocks, peaks around 20.
const NOISE = { seed: 122, scale: 10, magnitude: 16, offset: 6 };

const SIZE = 100;
const TOUR_RADIUS = 62;

export const mount: MountExample = () => {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
  const fps = new FPS();
  fps.scene.add(defaultLights());
  fps.renderer.setClearColor(0x80a0e0, 1);

  const world = blockWorld();
  const terrain = new VoxelTerrain(SIZE, world, { ...NOISE });
  terrain.generate();
  fps.add(terrain);
  const ground = (x: number, z: number) => terrain.heightMap[Math.floor(x)]?.[Math.floor(z)] ?? 0;

  // The tour circles outside the field at one height, looking in across the peaks.
  const peak = () => Math.max(...terrain.heightMap.flat());
  let tourHeight = Math.min(peak(), 90) + 14;

  const element = fps.start({ camera });

  return {
    game: fps,
    element,
    camera,
    tour(seconds) {
      const a = 0.6 + seconds * 0.04;
      camera.position.set(SIZE / 2 + Math.cos(a) * TOUR_RADIUS, tourHeight, SIZE / 2 + Math.sin(a) * TOUR_RADIUS);
      camera.lookAt(SIZE / 2, tourHeight * 0.3, SIZE / 2);
    },
    play: playerAtCamera(fps, camera, {}, (player: Player) => {
      // Maomi drops the player into the middle of the field.
      player.position = new THREE.Vector3(SIZE / 2, ground(SIZE / 2, SIZE / 2) + 3, SIZE / 2);
      const cursor = new LookAtCursor(player);
      fps.add(cursor);
      // A new terrain may bury whoever is walking: set them back on top of their column.
      const removePanel = terrainPanel(terrain, world.resources, element, () => {
        tourHeight = Math.min(peak(), 90) + 14;
        const { x, z } = player.position;
        player.position = new THREE.Vector3(x, ground(x, z) + 3, z);
      });
      return () => {
        removePanel();
        fps.remove(cursor);
      };
    }),
    dispose() {
      // The terrain leaves its materials to their owner.
      for (const t of world.textures) t.dispose();
      for (const m of new Set(Object.values(world.types).flat())) m.dispose();
    },
  };
};
