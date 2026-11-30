import * as THREE from 'three';

import { FPS } from 'wasmotion';
import { LookAtCursor } from 'wasmotion/cursor';
import { GraphicEntity } from 'wasmotion/entity';
import { defaultLights } from 'wasmotion/lights';
import type { Player } from 'wasmotion/player';
import { VoxelTerrain } from 'wasmotion/terrain/voxels';

import { playerAtCamera, type MountExample } from '../example';
import { blockWorld } from './materials';
import { terrainPanel } from './panel';

/* Maomi's block world (app/src/games/minecraft at bhirbec/maomi 00482fb), standalone: grass blocks
   hanging at every height under a pale blue sky, over a floor of grass, to jump across from one to
   the next. Play to walk it and reshape it from the Terrain panel. Maomi's ⌂ gate and world menu
   are left out. */

const SIZE = 100;
// Maomi's own noise, which swings 198 blocks every 10.
const NOISE = { seed: 122, scale: 10, magnitude: 198, offset: 25 };
const EYE = 2;

/** Maomi's look. Its noise asks for about 270,000 blocks against the 20,000 VoxelTerrain allots
    each block type, so in Chrome the overflowing types (dirt, stone, ores) fail to draw and only
    the grass tops float. Hide those types outright, the same picture without a failing draw. */
const likeMaomi = (terrain: VoxelTerrain) => {
  for (const mesh of terrain.three.children) {
    if (mesh instanceof THREE.InstancedMesh && mesh.count > mesh.instanceMatrix.count) mesh.count = 0;
  }
};

/** The column to start on: the middle of the largest run of floating blocks one jump apart (a rise
    of one block within two cells), the nearest to the centre among equals. Collision is each
    column's top block alone, so these are the platforms. */
const perch = (h: number[][]) => {
  const width = h.length;
  const seen = new Set<number>();
  let best: { x: number; z: number; size: number; d: number } | undefined;
  for (let x = 0; x < width; x++) {
    for (let z = 0; z < width; z++) {
      if (h[x][z] < 3 || seen.has(x * width + z)) continue;
      const run = [[x, z]];
      seen.add(x * width + z);
      for (let i = 0; i < run.length; i++) {
        const [a, b] = run[i];
        for (let dx = -2; dx <= 2; dx++) {
          for (let dz = -2; dz <= 2; dz++) {
            const [X, Z] = [a + dx, b + dz];
            if (X < 0 || Z < 0 || X >= width || Z >= width || seen.has(X * width + Z)) continue;
            if (h[X][Z] < 3 || Math.abs(h[X][Z] - h[a][b]) > 1) continue;
            seen.add(X * width + Z);
            run.push([X, Z]);
          }
        }
      }
      const cx = run.reduce((s, r) => s + r[0], 0) / run.length;
      const cz = run.reduce((s, r) => s + r[1], 0) / run.length;
      const [px, pz] = run.reduce((m, r) => (Math.hypot(r[0] - cx, r[1] - cz) < Math.hypot(m[0] - cx, m[1] - cz) ? r : m));
      const d = Math.hypot(px - width / 2, pz - width / 2);
      if (!best || run.length > best.size || (run.length === best.size && d < best.d)) best = { x: px, z: pz, size: run.length, d };
    }
  }
  const [x, z] = best ? [best.x, best.z] : [Math.floor(width / 2), Math.floor(width / 2)];
  return new THREE.Vector3(x + 0.5, h[x][z], z + 0.5);
};

/** Sends whoever falls off the field, or presses R, back to the perch. */
class Respawn extends GraphicEntity {
  constructor(private player: Player, private start: () => THREE.Vector3) {
    super();
    document.addEventListener('keydown', this.onKey);
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.code === 'KeyR') this.back();
  };

  back() {
    this.player.position = this.start().clone().setY(this.start().y + 1);
    this.player.controller.reset();
  }

  update() {
    if (this.player.position.y < -20) this.back();
  }

  dispose() {
    document.removeEventListener('keydown', this.onKey);
    super.dispose();
  }
}

export const mount: MountExample = () => {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
  const fps = new FPS();
  fps.scene.add(defaultLights());
  fps.renderer.setClearColor(0x80a0e0, 1);

  const world = blockWorld();
  const terrain = new VoxelTerrain(SIZE, world, { ...NOISE });
  terrain.generate();
  likeMaomi(terrain);
  fps.add(terrain);
  let start = perch(terrain.heightMap);

  const element = fps.start({ camera });

  return {
    game: fps,
    element,
    camera,
    // The view from the perch, turning slowly: where Play puts you.
    tour(seconds) {
      const a = 0.6 + seconds * 0.06;
      camera.position.set(start.x, start.y + EYE, start.z);
      camera.lookAt(start.x + Math.cos(a) * 30, start.y - 4, start.z + Math.sin(a) * 30);
    },
    play: playerAtCamera(fps, camera, {}, (player: Player) => {
      const respawn = new Respawn(player, () => start);
      respawn.back();
      const cursor = new LookAtCursor(player);
      fps.add(cursor);
      fps.add(respawn);
      const removePanel = terrainPanel(terrain, world.resources, element, () => {
        likeMaomi(terrain);
        start = perch(terrain.heightMap);
        respawn.back();
      });
      return () => {
        removePanel();
        fps.remove(respawn);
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
