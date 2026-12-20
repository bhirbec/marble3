// ABYSS, a Marble3 story (../README.md). The capture drives time through window.__scene and films
// what the scene's own camera sees: the shots are a `CameraTimeline` of Marble3's camera moves
// (abyss.ts), sought each frame, so the picture at a frame is the same however it was reached.
import * as THREE from 'three';
import { FPS } from 'marble3';
import { GraphicEntity } from 'marble3/entity';

import { Abyss } from './abyss';
import { Look } from './world/look';

const fps = new FPS();
let loaded = false;
fps.resume = () => void (loaded = true);

const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 600);
const look = new Look(fps, camera);
const story = new Abyss(fps, look, camera);

// The engine steps Bullet, then updates its entities, then draws: this one counts the frames and
// puts the story at the new one, so what is drawn is always a whole number of sixtieths.
let frame = 0;
class Clock extends GraphicEntity {
  update() {
    frame++;
    story.apply(frame, true);
  }
}
fps.add(new Clock());

document.body.appendChild(fps.start({ camera }));
story.apply(0, false);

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
    story.apply(frame, false);
  },
  probe: () => story.probe(frame),
  layout: () => story.layout(),
};
