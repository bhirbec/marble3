import * as THREE from 'three';

import { FPS } from 'wasmotion';
import { LookAtCursor } from 'wasmotion/cursor';
import { GraphicEntity } from 'wasmotion/entity';
import { defaultLights } from 'wasmotion/lights';
import type { Player } from 'wasmotion/player';
import { VoxelTerrain } from 'wasmotion/terrain/voxels';

import { playerAtCamera, type MountExample } from '../example';
import { Diamond } from './diamond';
import { rubble } from './materials';

/* Maomi's Asteroid world (app/src/games/asteroid at bhirbec/maomi 00482fb), standalone: a field of
   grey voxel rubble under the Milky Way, the sky slowly wheeling overhead. Maomi dropped an orb per
   quiz question and asked it when you touched one; here the field holds cut diamonds to collect,
   and the quiz, its top-left question panel and the content service it read from are gone. As in
   Maomi, every fifth find doubles your speed. */

// Maomi's field is 400 blocks across; a smaller one keeps the page's live preview light.
const SIZE = 128;
const WAVE = 12;
const TOUR_RADIUS = 34;

const sky = import.meta.glob<string>('./assets/milkyway/*.webp', { eager: true, query: '?url', import: 'default' });
const milkyWay = () => {
  const faces = ['left', 'right', 'up', 'down', 'front', 'back'].map((f) => sky[`./assets/milkyway/${f}.webp`]);
  const cube = new THREE.CubeTextureLoader().load(faces);
  cube.colorSpace = THREE.SRGBColorSpace;
  return cube;
};

/** Maomi's Sky: tipped over a third of a turn, then drifting slowly round every axis. */
class WheelingSky extends GraphicEntity {
  constructor(private scene: THREE.Scene) {
    super();
    scene.backgroundRotation.set(Math.PI / 3, 0, 0);
  }

  update(delta = 0) {
    const r = this.scene.backgroundRotation;
    const step = Math.min(delta, 0.1) * 0.005;
    r.set(r.x + step, r.y + step, r.z + step);
  }
}

export const mount: MountExample = () => {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
  const fps = new FPS();
  const background = milkyWay();
  fps.scene.background = background;
  fps.scene.add(defaultLights());
  fps.add(new WheelingSky(fps.scene));

  // Maomi's terrain: VoxelTerrain's own noise defaults, streamed around everything that moves.
  const materials = rubble();
  const terrain = new VoxelTerrain(SIZE, materials);
  terrain.generate();
  fps.add(terrain);
  const ground = (x: number, z: number) => terrain.heightMap[Math.floor(x)]?.[Math.floor(z)] ?? 0;

  // The diamonds of the current shower, and what to do when one is found (set when someone plays).
  const diamonds = new Set<Diamond>();
  let found = 0;
  let walker: { player: Player; collect: (d: Diamond) => void } | undefined;
  const shower = () => {
    for (let i = 0; i < WAVE; i++) {
      const d = new Diamond();
      const [x, z] = [6 + Math.random() * (SIZE - 12), 6 + Math.random() * (SIZE - 12)];
      d.position = new THREE.Vector3(x, ground(x, z) + 8 + Math.random() * 10, z);
      fps.add(d);
      diamonds.add(d);
      if (walker) d.enablePickup(fps, walker.player, () => walker!.collect(d));
    }
  };
  shower();

  const score = () => fps.hud.text('score', `💎 ${found} found · ${diamonds.size} left`, 'top-left');
  score();

  // The tour flies at one height over the highest ground near its circle. Following the ground
  // under it made the camera jump a whole block at every terrace it crossed.
  let lapTop = 0;
  for (let i = 0; i < 360; i++) {
    const a = (i / 360) * Math.PI * 2;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) lapTop = Math.max(lapTop, ground(SIZE / 2 + Math.cos(a) * TOUR_RADIUS + dx, SIZE / 2 + Math.sin(a) * TOUR_RADIUS + dz));
    }
  }
  const centre = ground(SIZE / 2, SIZE / 2) + 2;

  const element = fps.start({ camera });
  let bannerTimer: ReturnType<typeof setTimeout> | undefined;
  const banner = (text: string, ms: number) => {
    fps.hud.banner(text);
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => fps.hud.banner(''), ms);
  };

  return {
    game: fps,
    element,
    camera,
    tour(seconds) {
      const a = seconds * 0.05;
      camera.position.set(SIZE / 2 + Math.cos(a) * TOUR_RADIUS, lapTop + 5, SIZE / 2 + Math.sin(a) * TOUR_RADIUS);
      camera.lookAt(SIZE / 2, centre, SIZE / 2);
    },
    // Walk over a diamond, or aim at one and click, to pick it up.
    play: playerAtCamera(fps, camera, {}, (player) => {
      const cursor = new LookAtCursor(player);
      fps.add(cursor);
      const collect = (d: Diamond) => {
        diamonds.delete(d);
        found++;
        score();
        if (found % 5 === 0 && player.controller.walkSpeed < 40) {
          player.controller.walkSpeed *= 2;
          banner(`${found} diamonds! You're doing great — here's more speed.`, 2600);
        } else banner('+1 💎', 900);
        if (diamonds.size === 0) {
          banner('Every diamond found. Here comes another shower!', 2600);
          shower();
          score();
        }
      };
      walker = { player, collect };
      for (const d of diamonds) d.enablePickup(fps, player, () => collect(d));
      return () => {
        walker = undefined;
        fps.remove(cursor);
      };
    }),
    dispose() {
      // The terrain leaves its materials to their owner.
      clearTimeout(bannerTimer);
      background.dispose();
      for (const m of Object.values(materials.types)) m.dispose();
    },
  };
};
