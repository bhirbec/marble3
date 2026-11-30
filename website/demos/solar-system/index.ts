import * as THREE from 'three';

import { Game } from 'wasmotion';

import type { MountExample } from '../example';
import { SolarSystem, starfield } from './system';

/* An orrery of the real Solar System textures, backported from Maomi's walkable /space world: the
   camera circles the Sun until you drag to orbit; click (or tap) a planet for its facts. A Game
   scene: no physics, the HUD dialog carries the facts. */
export const mount: MountExample = () => {
  const game = new Game();
  const { scene, camera, renderer, hud, orbit } = game;
  scene.background = new THREE.Color(0x03040b);
  scene.add(starfield());
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  scene.add(new THREE.PointLight(0xfff2d0, 2.2, 0, 0)); // at the Sun, no falloff

  const system = new SolarSystem({ labelsFor: camera });
  scene.add(system.group);

  const element = game.start(0, 40, 0);
  camera.far = 4000;
  orbit.target.set(0, 0, 0);
  orbit.minDistance = 20;
  orbit.maxDistance = 320;

  let touring = true;
  orbit.addEventListener('start', () => { touring = false; });

  game.onFrame = (delta) => system.update(Math.min(delta, 0.1));
  hud.hint('Drag to orbit · click a planet');

  // A click is a press and release that barely moved; anything longer was an orbit drag.
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector2();
  const canvas = renderer.domElement;
  const onDown = (e: PointerEvent) => down.set(e.clientX, e.clientY);
  const onUp = (e: PointerEvent) => {
    if (down.distanceTo(new THREE.Vector2(e.clientX, e.clientY)) > 6) return;
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1), camera);
    const planet = system.pick(ray);
    if (!planet) return;
    hud.hint('');
    const { body } = planet;
    hud.dialog({ title: `${body.name} · ${body.kind}`, lines: [body.blurb, ...body.facts.map((f) => `• ${f}`)], onClose: () => hud.dialog(null) });
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);

  return {
    game,
    element,
    camera,
    tour(seconds) {
      if (!touring) return;
      const a = 0.6 + seconds * 0.05;
      camera.position.set(Math.cos(a) * 95, 34 + Math.sin(seconds * 0.07) * 10, Math.sin(a) * 95);
      camera.lookAt(0, 0, 0);
    },
    dispose() {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      system.dispose();
    },
  };
};
