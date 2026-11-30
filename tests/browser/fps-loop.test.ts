import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FPS, disposeGame } from '../../src/index';
import { Box } from '../../src/object';
import { Player } from '../../src/player';
import { Grid } from '../../src/terrain/grid';

/* The FPS frame itself: these need the renderer an FPS constructs, so they run in a browser. */

const mounted: HTMLElement[] = [];
afterEach(() => {
  mounted.forEach((el) => { disposeGame(el); el.remove(); });
  mounted.length = 0;
});

const start = (fps: FPS, subject: Player | { camera: THREE.PerspectiveCamera }) => {
  const el = subject instanceof Player ? fps.start(subject) : fps.start(subject);
  document.body.appendChild(el);
  mounted.push(el);
};

const crateAt = (x: number, y: number) => {
  const crate = new Box();
  crate.position = new THREE.Vector3(x, y, 0);
  return crate;
};

describe('FPS collision callbacks', () => {
  it('fire for a registered pair while it touches, whichever way round it was registered', () => {
    const fps = new FPS();
    const floor = new Box({ width: 20, height: 1, depth: 20, mass: 0 });
    const [crate, other] = [crateAt(0, 3), crateAt(6, 3)];
    [floor, crate, other].forEach((e) => fps.add(e));
    const landed = vi.fn();
    const never = vi.fn();
    fps.registerCollisionCallback(floor, crate, landed);
    fps.registerCollisionCallback(other, crate, never);

    const frames = (n: number) => {
      for (let i = 0; i < n; i++) {
        fps.world.stepSimulation(1 / 60, fps.maxSubSteps, fps.timeStep);
        fps.manageCollisions();
      }
    };
    frames(20); // still in the air
    expect(landed).not.toHaveBeenCalled();
    frames(60);
    expect(landed.mock.calls.length).toBeGreaterThan(1); // every frame of the contact
    expect(new Set(landed.mock.calls[0])).toEqual(new Set([floor, crate]));
    expect(never).not.toHaveBeenCalled();
    fps.dispose();
  });
});

describe('FPS loop', () => {
  it('steps the world each frame once loading is done, and holds it while paused', async () => {
    const fps = new FPS();
    const crate = crateAt(0, 5);
    fps.add(new Grid(20));
    fps.add(crate);
    start(fps, { camera: new THREE.PerspectiveCamera() });
    await expect.poll(() => crate.three.position.y, { timeout: 5000 }).toBeLessThan(1);

    fps.pause();
    crate.position = new THREE.Vector3(0, 5, 0);
    await new Promise((r) => setTimeout(r, 200));
    expect(crate.position.y).toBe(5);
    fps.resume();
    await expect.poll(() => crate.position.y, { timeout: 5000 }).toBeLessThan(4);
  });

  it('drives a player: it lands on the ground and the camera rides at eye height', async () => {
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
    const fps = new FPS();
    const player = new Player({ camera, forceTouch: false });
    player.position = new THREE.Vector3(0, 3, 0);
    fps.add(new Grid(100));
    fps.add(player);
    start(fps, player);
    await expect.poll(() => player.controller.grounded, { timeout: 5000 }).toBe(true);
    await expect.poll(() => camera.position.y, { timeout: 5000 }).toBeCloseTo(2, 1);
    expect(camera.parent).toBe(fps.scene);
  });
});
