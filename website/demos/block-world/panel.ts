import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import type { VoxelTerrain } from 'wasmotion/terrain/voxels';

import type { Resource } from './materials';

/* Maomi's terrain panel (app/src/games/minecraft/ui.tsx): width, seed, the terrain noise and each
   resource's scarcity and scale, regenerating the world when a value is set. Width tops out at 200
   here (Maomi's 500 is millions of blocks), and the seed now reseeds the noise, which in Maomi it
   did not. Returns what removes it. */
export function terrainPanel(terrain: VoxelTerrain, resources: Record<string, Resource>, container: HTMLElement, regenerated: () => void) {
  const gui = new GUI({ title: 'Terrain' });
  // lil-gui floats top-right, where the play page's bar and its controls note sit.
  gui.domElement.style.top = '112px';
  // Open on a phone, it covers the jump button.
  if (matchMedia('(pointer: coarse)').matches) gui.close();
  container.appendChild(gui.domElement);

  const reseed = () => {
    let s = terrain.noiseParams.seed + 1;
    terrain.simplex = new SimplexNoise({ random: () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646 });
  };
  gui.add(terrain, 'width', 10, 200, 10).name('Width');
  gui.add(terrain.noiseParams, 'seed', 0, 1000, 1).name('Seed').onChange(reseed);

  const shape = gui.addFolder('Terrain');
  shape.add(terrain.noiseParams, 'scale', 1, 100, 1).name('Scale');
  shape.add(terrain.noiseParams, 'magnitude', 0, 200, 1).name('Magnitude');
  shape.add(terrain.noiseParams, 'offset', 0, 100, 1).name('Offset');

  for (const [id, resource] of Object.entries(resources)) {
    const folder = gui.addFolder(id).close();
    folder.add(resource, 'scarcity', 0, 1).name('Scarcity');
    folder.add(resource.scale, 'x', 10, 100, 10).name('X Scale');
    folder.add(resource.scale, 'y', 10, 100, 10).name('Y Scale');
    folder.add(resource.scale, 'z', 10, 100, 10).name('Z Scale');
  }

  gui.onFinishChange(() => {
    terrain.generate();
    regenerated();
  });
  return () => gui.destroy();
}
