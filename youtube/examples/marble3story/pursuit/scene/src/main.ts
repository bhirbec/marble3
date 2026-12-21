// PURSUIT, a Marble3 story (../../README.md). The capture drives time and the camera through
// window.__scene; the chase is a function of the scene's frame count, and says which of its motion is Bullet's.
import * as THREE from 'three';
import { FPS } from 'marble3';
import { GraphicEntity } from 'marble3/entity';

import { Chase } from './story/chase';
import { type Aux, Look } from './world/look';
import { Sky } from './world/sky';

const fps = new FPS();
let loaded = false;
fps.resume = () => void (loaded = true);

const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 30000);
const sky = new Sky();
fps.scene.add(sky.mesh);
const look = new Look(fps, camera, sky.mesh);
const chase = new Chase(fps);
const draw = fps.renderFrame;
fps.renderFrame = (scene, view) => {
  chase.beforeRender(camera, look);
  draw?.(scene, view);
};

// The engine steps Bullet, then updates its entities, then draws: this one counts the frames and
// puts the chase at the new one, so what is drawn is always a whole number of sixtieths.
let frame = 0;
class Clock extends GraphicEntity {
  update() {
    frame++;
    chase.apply(frame, true);
  }
}
fps.add(new Clock());

const target = new THREE.Vector3(500, 0, 0);
const aim = () => {
  camera.up.copy(look.cameraUp);
  camera.lookAt(target);
};
camera.position.set(-60, 30, 40);
aim();
document.body.appendChild(fps.start({ camera }));
chase.apply(0, false);

declare global {
  interface Window {
    __scene: unknown;
  }
}
window.__scene = {
  ready: () => loaded && !document.body.textContent?.includes('Loading…'),
  go() {
    fps.paused = false;
  },
  /** A run nobody films draws nothing: the dry runs are then a few times quicker, and log the same. */
  blind() {
    fps.renderFrame = () => {};
  },
  /** Look development only: the authored motion at a frame, with no physics run. */
  seek(f: number) {
    frame = f;
    chase.apply(frame, false);
  },
  probe: () => chase.probe(frame),
  layout: () => chase.layout(),
  setCamera(pos: number[], at: number[], fov?: number) {
    camera.position.set(pos[0], pos[1], pos[2]);
    target.set(at[0], at[1], at[2]);
    aim();
    if (fov && fov !== camera.fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  },
  setAux(aux: Aux) {
    look.set(aux);
    if (aux.up) aim();
  },
};
