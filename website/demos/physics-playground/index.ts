import * as THREE from 'three';

import { FPS } from 'wasmotion';
import { Box, Icosahedron, Sphere, Torus } from 'wasmotion/object';
import { Grid } from 'wasmotion/terrain/grid';
import { defaultLights } from 'wasmotion/lights';

import { playerAtCamera, type MountExample } from '../example';
import * as Fractal from './fractals';

/* The kitchen-sink FPS demo: every primitive body falling onto a grid floor, and a player to walk
   among them (click to grab the mouse, WASD + space). */
export const mount: MountExample = () => {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
  const fps = new FPS();

  fps.scene.add(defaultLights());

  const sphere = new Sphere();
  sphere.position = new THREE.Vector3(3, 5, 0.1);
  fps.add(sphere);

  const box = new Box();
  box.position = new THREE.Vector3(2.5, 10, 0.25);
  fps.add(box);

  // Convex-hull bodies: exact for the icosahedron, a solid lens for the torus.
  const ico = new Icosahedron({ radius: 2 });
  ico.position = new THREE.Vector3(-3, 6, -8);
  fps.add(ico);

  const torus = new Torus({ radius: 2, tube: 0.6 });
  torus.position = new THREE.Vector3(0, 12, -10);
  fps.add(torus);

  // Visual-only procedural shapes: plain scene objects, no physics.
  const broccoli = Fractal.RomanescoBroccoli(0, 1.5, 3);
  broccoli.position.set(6, 3, -12);
  fps.scene.add(broccoli);

  const sponge = Fractal.MengerSponge(2, 4);
  sponge.position.set(-7, 3, -12);
  fps.scene.add(sponge);

  fps.add(new Grid(200));

  const element = fps.start({ camera });
  return {
    game: fps,
    element,
    camera,
    tour(seconds) {
      const a = 1.2 + seconds * 0.08;
      camera.position.set(Math.cos(a) * 14, 4, -5 + Math.sin(a) * 14);
      camera.lookAt(0, 1.5, -5);
    },
    play: playerAtCamera(fps, camera),
  };
};
