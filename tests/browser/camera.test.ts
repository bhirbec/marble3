import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';

import { FPS, disposeGame } from '../../src/index';
import { CameraRig, CameraTimeline, orbit, travel } from '../../src/camera';
import { Box } from '../../src/object';

/* The rig inside a real FPS: the view it takes, the frame it is updated in, and what teardown leaves. */

const mounted: HTMLElement[] = [];
afterEach(() => {
  mounted.forEach((el) => { disposeGame(el); el.remove(); });
  mounted.length = 0;
});

const mount = (fps: FPS, camera = new THREE.PerspectiveCamera()) => {
  const el = fps.start({ camera });
  document.body.appendChild(el);
  mounted.push(el);
  return el;
};

const timeline = () =>
  new CameraTimeline([
    { name: 'in', duration: 2, move: travel([{ position: [0, 2, 12], target: [0, 1, 0], fov: 50 }, { position: [0, 2, 6], target: [0, 1, 0], fov: 40 }], { easing: 'linear' }) },
    { name: 'round', duration: 2, move: orbit({ center: [0, 1, 0], radius: 6, azimuth: [Math.PI / 2, Math.PI], height: 1, fov: 40, easing: 'linear' }) },
  ]);

describe('CameraRig in an FPS', () => {
  it('takes the view when the world starts, is drawn through, and follows the canvas', () => {
    const fps = new FPS();
    const startCamera = new THREE.PerspectiveCamera();
    const rig = new CameraRig({ timeline: timeline() });
    fps.add(rig);
    expect(fps.viewCamera).toBeUndefined();
    mount(fps, startCamera);

    // start() updates every entity once before the first frame: the rig is already the view.
    expect(fps.viewCamera).toBe(rig.camera);
    expect(rig.camera.parent).toBe(rig.three);
    expect(rig.three.parent).toBe(fps.scene);
    const canvas = fps.renderer.getSize(new THREE.Vector2());
    expect(rig.camera.aspect).toBeCloseTo(canvas.x / canvas.y, 6);

    let drawnThrough: THREE.Camera | undefined;
    fps.renderFrame = (scene, camera) => { drawnThrough = camera; fps.renderer.render(scene, camera); };
    fps.renderFrame(fps.scene, fps.viewCamera ?? startCamera);
    expect(drawnThrough).toBe(rig.camera);

    fps.renderer.setSize(360, 640);
    fps.update(0);
    expect(rig.camera.aspect).toBeCloseTo(360 / 640, 6);
  });

  it('plays with the world: paused it holds, updated it moves, and a body it follows carries it', () => {
    const fps = new FPS();
    const crate = new Box({ position: new THREE.Vector3(0, 40, 0) });
    const chase = new CameraTimeline([
      { duration: 5, move: travel([{ position: [0, 1, 8], target: [0, 0, 0] }]), follow: crate.three },
    ]);
    const rig = new CameraRig({ timeline: chase });
    fps.add(crate);
    fps.add(rig);
    mount(fps);
    const before = rig.camera.position.y;
    expect(before).toBeCloseTo(41, 3);

    for (let i = 0; i < 30; i++) {
      fps.world.stepSimulation(1 / 60, fps.maxSubSteps, fps.timeStep);
      fps.update(1 / 60);
    }
    expect(rig.time).toBeCloseTo(0.5, 6);
    // The crate has fallen about a metre and a quarter under gravity; the camera rode down with it.
    expect(rig.camera.position.y).toBeLessThan(before - 0.8);
    expect(rig.camera.position.y - crate.three.position.y).toBeCloseTo(1, 3);
  });

  it('gives the view back when removed, and tears down with the game', () => {
    const fps = new FPS();
    const fixed = new THREE.PerspectiveCamera();
    fps.viewCamera = fixed;
    const rig = new CameraRig({ timeline: timeline() });
    fps.add(rig);
    const el = mount(fps);
    expect(fps.viewCamera).toBe(rig.camera);
    fps.remove(rig);
    expect(fps.viewCamera).toBe(fixed);
    expect(rig.three.parent).toBeNull();

    const again = new CameraRig({ timeline: timeline() });
    fps.add(again);
    fps.update(0);
    expect(fps.viewCamera).toBe(again.camera);
    disposeGame(el);
    expect(fps.viewCamera).toBe(fixed);
    expect(again.playing).toBe(false);
  });
});
