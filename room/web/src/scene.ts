import * as THREE from 'three';
import { FPS } from 'marble3';
import type { PhysicEntity, PoseSource } from 'marble3/entity';
import { defaultLights } from 'marble3/lights';
import { Box, Sphere } from 'marble3/object';

import type { Solid, WorldDescription } from './protocol';

/* The room's world as Marble3 entities, built from the server's description. `place` is where the
   two modes part: with a pose source a body is only drawn, from the room's state; without one the
   page's own Bullet simulates it. */

const materials = new Map<string, THREE.Material>();

const plain = (color: string) => {
  let material = materials.get(color);
  if (!material) materials.set(color, (material = new THREE.MeshStandardMaterial({ color, roughness: 0.7 })));
  return material;
};

// A player's ball: its colour with a pale band and a spot, so that its rolling shows.
const marked = (color: string) => {
  const key = `ball:${color}`;
  let material = materials.get(key);
  if (!material) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const g = canvas.getContext('2d');
    if (g) {
      g.fillStyle = color;
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.fillRect(0, 54, 256, 20);
      g.beginPath();
      g.arc(64, 30, 14, 0, 2 * Math.PI);
      g.arc(192, 98, 14, 0, 2 * Math.PI);
      g.fill();
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    materials.set(key, (material = new THREE.MeshStandardMaterial({ map, roughness: 0.35 })));
  }
  return material;
};

export interface Scene {
  fps: FPS;
  camera: THREE.PerspectiveCamera;
  element: HTMLElement;
  /** Adds a moving body. With `pose` it is drawn from that source and not simulated here. */
  place(solid: Solid, options?: { pose?: PoseSource; player?: boolean }): PhysicEntity;
}

export function buildScene(world: WorldDescription): Scene {
  const fps = new FPS();
  fps.renderer.setClearColor(0x9cc4e4);
  fps.scene.add(defaultLights({ shadowExtent: world.arena + 6 }));

  const build = (solid: Solid, mass: number, material: THREE.Material, pose?: PoseSource): PhysicEntity => {
    const common = {
      mass,
      material,
      pose,
      position: new THREE.Vector3(...solid.pos),
      quaternion: new THREE.Quaternion(...solid.quat),
    };
    return solid.kind === 'ball'
      ? new Sphere({ radius: solid.size[0], ...common })
      : new Box({ width: solid.size[0], height: solid.size[1], depth: solid.size[2], ...common });
  };
  for (const solid of world.statics) fps.add(build(solid, 0, plain(solid.color)));

  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 500);
  const element = fps.start({ camera });
  return {
    fps,
    camera,
    element,
    place(solid, { pose, player = false } = {}) {
      const entity = build(solid, solid.mass, player ? marked(solid.color) : plain(solid.color), pose);
      fps.add(entity);
      return entity;
    },
  };
}
