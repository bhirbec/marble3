// SEED, a Marble3 story world (../README.md). The capture drives time and the camera through
// window.__scene; an episode is a function of the scene's frame count wherever it can be, and says
// which of its motion is Bullet's.
import * as THREE from 'three';
import { FPS } from 'marble3';
import { GraphicEntity } from 'marble3/entity';

import { Landfall } from './ep1/episode';
import { Look, type Aux } from './world/look';
import { Sky } from './world/sky';

const fps = new FPS();
let loaded = false;
fps.resume = () => void (loaded = true);

const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 4000);
const sky = new Sky();
fps.add(sky);
fps.scene.environment = sky.texture;
fps.scene.environmentIntensity = 0.5;
const look = new Look(fps, camera, [sky.three]);
const episode = new Landfall(fps, look, sky);

// The engine steps Bullet, then updates its entities, then draws: this one counts the frames and
// puts the episode at the new one, so what is drawn is always a whole number of sixtieths.
let frame = 0;
class Clock extends GraphicEntity {
  update() {
    frame++;
    episode.apply(frame, true);
    look.set({}, frame / 60);
  }
}
fps.add(new Clock());

camera.position.set(episode.site.x + 16, episode.ground + 6, episode.site.z + 18);
camera.lookAt(episode.site.x, episode.ground + 2, episode.site.z);
document.body.appendChild(fps.start({ camera }));
episode.apply(0, false);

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
  /** Look development only: where a dry run found the capsule at rest, for frames that are sought rather than run. */
  rest(x: number, z: number) {
    episode.rest(x, z);
  },
  /** Look development only: the authored motion at a frame, with no physics run. */
  seek(f: number) {
    frame = f;
    episode.apply(frame, false);
    look.set({}, frame / 60);
  },
  probe: () => episode.probe(frame),
  layout: () => episode.layout(),
  setCamera(pos: number[], at: number[], fov?: number) {
    camera.position.set(pos[0], pos[1], pos[2]);
    camera.lookAt(at[0], at[1], at[2]);
    if (fov && fov !== camera.fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  },
  setAux(aux: Aux) {
    look.set(aux, frame / 60);
  },
};
