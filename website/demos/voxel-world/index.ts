import * as THREE from 'three';

import { FPS } from 'wasmotion';
import { VoxelTerrain } from 'wasmotion/terrain/voxels';
import { createSkybox } from 'wasmotion/skybox';
import { defaultLights } from 'wasmotion/lights';

import { playerAtCamera, type MountExample } from '../example';

/* A procedurally generated voxel island under a night sky: simplex-noise heights, greedy
   block merging, and physics streamed in around the player as they walk. */
export const mount: MountExample = () => {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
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

  const element = fps.start({ camera });
  return {
    game: fps,
    element,
    camera,
    tour(seconds) {
      const a = seconds * 0.05;
      camera.position.set(size / 2 + Math.cos(a) * 26, 16, size / 2 + Math.sin(a) * 26);
      camera.lookAt(size / 2, 4, size / 2);
    },
    play: playerAtCamera(fps, camera),
  };
};
