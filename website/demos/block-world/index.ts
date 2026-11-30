import * as THREE from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';

import { FPS } from 'wasmotion';
import { TOUCH_ENABLED, type Player } from 'wasmotion/player';
import { defaultLights } from 'wasmotion/lights';
import { VoxelTerrain } from 'wasmotion/terrain/voxels';

import { playerAtCamera, type MountExample } from '../example';
import { blockMaterials } from './tiles';

/* A block world, backported from Maomi's voxel sandbox: moss-topped columns over plum soil, with
   slate, amber and glowing crystal veins wherever a cliff cuts into the noise. Walk it, dig a
   column down (click, or Q) or build one up (right click, or E), and roll a new island. */

const SIZE = 80;
const TOUR_RADIUS = 26;
const REACH = 8;
const MAX_HEIGHT = 40;

// Maomi's ore rule: 3D simplex noise per resource, the first one above its threshold wins.
const RESOURCES = [
  { id: 'slate', scale: 30, scarcity: 0.5 },
  { id: 'amber', scale: 20, scarcity: 0.5 },
  { id: 'crystal', scale: 10, scarcity: 0.5 },
];

const rng = (seed: number) => ({
  random: () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  },
});

const sky = () => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 2, height: 256 });
  const c = canvas.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#6d6fd8');
  g.addColorStop(0.55, '#c9a6e8');
  g.addColorStop(1, '#ffd2b0');
  c.fillStyle = g;
  c.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

export const mount: MountExample = () => {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
  const fps = new FPS();
  const background = sky();
  fps.scene.background = background;
  fps.scene.fog = new THREE.Fog(0xf3c7b8, 40, 120);
  fps.scene.add(defaultLights({ shadowExtent: 60, shadowCenter: new THREE.Vector3(SIZE / 2, 0, SIZE / 2) }));

  const { types, textures } = blockMaterials();
  const ores = new SimplexNoise(rng(9));
  const dug = new Set<string>();
  const terrain = new VoxelTerrain(
    SIZE,
    {
      types,
      getTypeAt(x, y, z, t) {
        if (y === t.heightMap[x][z] && !dug.has(`${x},${z}`)) return 'moss';
        const vein = RESOURCES.find((r) => ores.noise3d(x / r.scale, y / r.scale, z / r.scale) > r.scarcity);
        return vein?.id ?? 'soil';
      },
    },
    { seed: 122, scale: 26, magnitude: 11, offset: 8 },
  );
  terrain.generate();
  fps.add(terrain);

  // The column under the screen's centre, within reach.
  const ray = new THREE.Raycaster(undefined, undefined, 0, REACH);
  const aim = () => {
    ray.setFromCamera(new THREE.Vector2(0, 0), camera);
    const [hit] = ray.intersectObjects(terrain.three.children, false);
    if (!hit?.face) return;
    const inside = hit.point.clone().addScaledVector(hit.face.normal, -0.5);
    const [x, z] = [Math.floor(inside.x), Math.floor(inside.z)];
    return x >= 0 && z >= 0 && x < SIZE && z < SIZE ? { x, z } : undefined;
  };
  // Rebuild the mesh and drop the streamed collision bodies; the terrain streams fresh ones next frame.
  const reshape = () => {
    terrain.generateMeshes();
    terrain.unregisterPhysics(fps.world);
  };
  const edit = (dy: number, standing?: THREE.Vector3) => {
    const cell = aim();
    if (!cell) return;
    if (dy > 0 && standing && Math.floor(standing.x) === cell.x && Math.floor(standing.z) === cell.z) return;
    const h = terrain.heightMap[cell.x][cell.z];
    terrain.heightMap[cell.x][cell.z] = THREE.MathUtils.clamp(h + dy, 0, MAX_HEIGHT);
    if (dy < 0) dug.add(`${cell.x},${cell.z}`);
    reshape();
  };

  const ground = (x: number, z: number) => terrain.heightMap[Math.floor(x)]?.[Math.floor(z)] ?? 0;
  // The tour flies at one height over the highest ground near its circle. Following the ground
  // under it made the camera jump a whole block at every terrace it crossed.
  const highestOnLap = (radius: number) => {
    let top = 0;
    for (let i = 0; i < 360; i++) {
      const a = (i / 360) * Math.PI * 2;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) top = Math.max(top, ground(SIZE / 2 + Math.cos(a) * radius + dx, SIZE / 2 + Math.sin(a) * radius + dz));
      }
    }
    return top;
  };
  let lapTop = highestOnLap(TOUR_RADIUS);

  let seed = 122;
  let walker: Player | undefined;
  const island = () => {
    seed = (seed * 48271) % 2147483647;
    terrain.simplex = new SimplexNoise(rng(seed));
    dug.clear();
    terrain.generate();
    terrain.unregisterPhysics(fps.world);
    lapTop = highestOnLap(TOUR_RADIUS);
    // The new heights may bury whoever is walking: set them back on top.
    if (walker) {
      const { x, z } = walker.position;
      walker.position = new THREE.Vector3(x, ground(x, z) + 2, z);
    }
  };

  const element = fps.start({ camera });
  fps.hud.button('island', 'New island', island, 'top-left');

  return {
    game: fps,
    element,
    camera,
    tour(seconds) {
      const a = 0.8 + seconds * 0.04;
      camera.position.set(SIZE / 2 + Math.cos(a) * TOUR_RADIUS, lapTop + 6, SIZE / 2 + Math.sin(a) * TOUR_RADIUS);
      camera.lookAt(SIZE / 2, 7, SIZE / 2);
    },
    play: playerAtCamera(fps, camera, {}, (player) => {
      walker = player;
      const onDown = (e: MouseEvent) => {
        if (!document.pointerLockElement) return;
        edit(e.button === 2 ? 1 : -1, player.position);
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.code === 'KeyQ') edit(-1);
        if (e.code === 'KeyE') edit(1, player.position);
      };
      const noMenu = (e: Event) => e.preventDefault();
      document.addEventListener('mousedown', onDown);
      document.addEventListener('keydown', onKey);
      element.addEventListener('contextmenu', noMenu);
      if (TOUCH_ENABLED) {
        fps.hud.button('dig', 'Dig', () => edit(-1), 'top');
        fps.hud.button('build', 'Build', () => edit(1, player.position), 'top');
      }
      // A dot at the centre: what you dig or build is what it covers.
      const dot = Object.assign(document.createElement('div'), { ariaHidden: 'true' });
      Object.assign(dot.style, { width: '6px', height: '6px', borderRadius: '50%', background: '#fff', boxShadow: '0 0 0 2px rgba(0,0,0,0.45)' });
      fps.hud.mount('center', dot);
      return () => {
        walker = undefined;
        document.removeEventListener('mousedown', onDown);
        document.removeEventListener('keydown', onKey);
        element.removeEventListener('contextmenu', noMenu);
        fps.hud.mount('center', null);
      };
    }),
    dispose() {
      // The terrain leaves its materials to their owner.
      background.dispose();
      for (const t of textures) t.dispose();
      for (const m of new Set(Object.values(types).flat())) m.dispose();
    },
  };
};
