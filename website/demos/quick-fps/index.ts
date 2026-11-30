import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

import { FPS } from 'wasmotion';
import { LookAtCursor } from 'wasmotion/cursor';
import { defaultLights } from 'wasmotion/lights';
import type { Player } from 'wasmotion/player';

import { playerAtCamera, type MountExample } from '../example';
import { QuickFpsCombat } from './combat';
import { Enemy, ENEMY_KINDS } from './enemy';
import Terrain from './terrain';

/* Quick FPS: an arena of tiled pillars under a sunset, where waves of enemies chase you — red
   walkers, flyers that drop cages, pink brutes and a green boss. Click (or hold) to shoot the gun
   in your hand, F to switch between three. In the preview a few walkers chase a point circling the
   arena instead of you. */

const TOUR_RADIUS = 42;

/** A low sun in three.js's sky model, drawn by a shader: no texture to load. */
const sunset = () => {
  const sky = new Sky();
  sky.scale.setScalar(2000);
  const u = sky.material.uniforms;
  u.turbidity.value = 8;
  u.rayleigh.value = 2.5;
  u.mieCoefficient.value = 0.005;
  u.mieDirectionalG.value = 0.85;
  u.sunPosition.value.setFromSphericalCoords(1, THREE.MathUtils.degToRad(87), THREE.MathUtils.degToRad(200));
  return sky;
};

export const mount: MountExample = () => {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
  const fps = new FPS();
  fps.scene.add(defaultLights());
  const sky = sunset();
  fps.scene.add(sky);
  // The sky model is in physical units; without tone mapping it burns to white.
  fps.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  fps.renderer.toneMappingExposure = 0.6;

  const terrain = new Terrain();
  for (const e of terrain.entities) fps.add(e);

  // What the preview's walkers chase: a point going round the arena, seen through the tour camera.
  const decoy = { position: new THREE.Vector3(), camera } as unknown as Player;
  let walkers = [0, 1, 2, 3, 4].map((i) => {
    const e = new Enemy(decoy, ENEMY_KINDS.red);
    e.position = new THREE.Vector3(Math.cos(i * 1.26) * 30, 3, Math.sin(i * 1.26) * 30);
    fps.add(e);
    return e;
  });

  const element = fps.start({ camera });

  return {
    game: fps,
    element,
    camera,
    tour(seconds) {
      const a = seconds * 0.05;
      decoy.position.set(Math.cos(-a * 3) * 14, -1, Math.sin(-a * 3) * 14);
      camera.position.set(Math.cos(a) * TOUR_RADIUS, 14, Math.sin(a) * TOUR_RADIUS);
      camera.lookAt(0, -2, 0);
    },
    play: playerAtCamera(fps, camera, {}, (player) => {
      for (const e of walkers) fps.remove(e);
      walkers = [];
      player.position = new THREE.Vector3(0, 0, 0);
      const cursor = new LookAtCursor(player);
      fps.add(cursor);
      const combat = new QuickFpsCombat(fps, camera, player, element);
      fps.add(combat);
      return () => {
        fps.remove(combat);
        fps.remove(cursor);
      };
    }),
    dispose() {
      terrain.material.map?.dispose();
      terrain.material.dispose();
      sky.geometry.dispose();
      sky.material.dispose();
    },
  };
};
