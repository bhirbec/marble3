import * as THREE from 'three';
import * as bullet from 'marble3/bullet';
import { FPS } from 'marble3';
import { Player, TOUCH_ENABLED } from 'marble3/player';

import type { MountExample } from '../example';
import { Sounds } from './audio';
import { Miner } from './miner';
import { buildWorld } from './world';

/* Asteroid mining: the world of the film SEED, played from inside its robot. Until someone plays,
   the camera circles the robot standing on the landing floor; Start puts you behind its visor,
   facing the hill it mined in the film. */

/**
 * The robot's size, from its rig (seed/world/robot.ts): 13.7 units to the crown, the visor at 13.
 * The rim lies some 38 below the landing floor, so the fall reset is set past it.
 */
const ROBOT = { radius: 2, height: 13.6, eyeHeight: 13, walkSpeed: 7.5, jumpSpeed: 6.5, stepHeight: 2.2, fallReset: 60, lookSmoothing: 0.012 };
/** The play page's own cap on device pixels per CSS pixel (gallery/stage.ts). */
const MAX_PIXEL_RATIO = 1.5;
/**
 * Device pixels a frame may cover. With the grade's bloom, an Apple M1's GPU took 28 ms for a
 * 1512 × 945 window at 1.5 device pixels (3.2 million), 21 at 1.25 and 14 at 1: past this budget
 * the ratio comes down, though never below 1.
 */
const PIXEL_BUDGET = 1.6e6;
/** An asteroid's pull on loose rock and crystals: slow arcs, as in the film. */
const GRAVITY = 4;

export const mount: MountExample = ({ still }) => {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
  const fps = new FPS();
  const gravity = new bullet.btVector3(0, -GRAVITY, 0);
  fps.world.setGravity(gravity);
  bullet.destroy(gravity);

  const coarse = matchMedia('(pointer: coarse)').matches;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const world = buildWorld(fps, camera, { shadowSize: coarse ? 1024 : 2048 });
  const { quarry, figure, sky, look, forward } = world;
  fps.add(sky);
  fps.add(quarry);
  // The page resizes the renderer to its box: the film's composer follows, and past PIXEL_BUDGET
  // device pixels the ratio comes down instead of the frame rate.
  const renderer = fps.renderer;
  const setSize = renderer.setSize.bind(renderer);
  renderer.setSize = (width, height, style) => {
    const ratio = Math.min(devicePixelRatio, MAX_PIXEL_RATIO, Math.max(1, Math.sqrt(PIXEL_BUDGET / Math.max(1, width * height))));
    if (Math.abs(renderer.getPixelRatio() - ratio) > 1e-3) renderer.setPixelRatio(ratio);
    setSize(width, height, style);
    world.resize(width, height);
  };

  const element = fps.start({ camera });
  const sounds = new Sounds();
  const base = figure.robot.base;
  const chest = base.clone().setY(base.y + 7.5);

  return {
    game: fps,
    element,
    camera,
    tour(seconds) {
      const t = still ? 0 : seconds;
      figure.idle(t, still);
      // An arc in front of the robot, never behind it, inside the ring of hills: its face, the
      // hills and the galaxy beyond.
      const turn = 0.5 * Math.sin(t * 0.05) + 0.25;
      const way = forward.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
      camera.position.copy(base).addScaledVector(way, 17);
      camera.position.y = Math.max(base.y + 6, quarry.ground(camera.position.x, camera.position.z) + 3) + 1.2 * Math.sin(t * 0.07);
      camera.lookAt(chest);
      quarry.detail(camera.position);
      sky.turn(t, devicePixelRatio);
      look.set({}, t);
    },
    play() {
      sounds.start();
      figure.mesh.visible = figure.core.three.visible = false;
      const ground = quarry.ground(base.x, base.z);
      const player = new Player({ camera, ...ROBOT });
      player.position = new THREE.Vector3(base.x, ground + ROBOT.height / 2 + 0.05, base.z);
      player.three.visible = false;
      camera.position.set(base.x, ground + ROBOT.eyeHeight, base.z);
      camera.lookAt(base.x + forward.x * 30, ground + 6, base.z + forward.z * 30);
      fps.add(player);
      const miner = new Miner(fps, camera, player, world, sounds, { reducedMotion, touch: TOUCH_ENABLED });
      fps.add(miner);
      // For the site's browser checks, as __stages is for every example.
      Object.assign(window, { __mining: { player, miner, quarry, sounds } });
      return () => {
        Reflect.deleteProperty(window, '__mining');
        fps.remove(miner);
        fps.remove(player);
        sounds.suspend();
        figure.mesh.visible = figure.core.three.visible = true;
      };
    },
    dispose() {
      sounds.dispose();
      world.dispose();
    },
  };
};
