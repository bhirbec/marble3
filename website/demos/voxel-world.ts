import * as THREE from 'three';

import { FPS } from '@maomi/sge';
import { Player } from '@maomi/sge/player';
import { VoxelTerrain } from '@maomi/sge/terrain/voxels';
import { createSkybox } from '@maomi/sge/skybox';
import { defaultLights } from '@maomi/sge/lights';

/* A procedurally generated voxel island under a night sky: simplex-noise heights, greedy
   block merging, and physics streamed in around the player as they walk. */
export const createGame = (): HTMLElement => {
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 4000);
  const fps = new FPS();

  fps.scene.add(createSkybox('/assets/skybox/night'));
  fps.scene.add(defaultLights({ shadowExtent: 60 }));

  const size = 96;
  const materials = {
    types: {
      grass: new THREE.MeshLambertMaterial({ color: 0x4c9f45 }),
      rock: new THREE.MeshLambertMaterial({ color: 0x8a8577 }),
    },
    getTypeAt(_x: number, y: number): string {
      return y > 6 ? 'rock' : 'grass';
    },
  };
  const terrain = new VoxelTerrain(size, materials, { seed: 31, scale: 60, magnitude: 9, offset: 1 });
  terrain.generate();
  fps.add(terrain);

  const player = new Player({ camera });
  player.position = new THREE.Vector3(size / 2, 16, size / 2);
  fps.add(player);

  return fps.start(player);
};
