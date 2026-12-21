import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DesktopController } from '../../src/player/desktop-controller';

const key = (type: 'keydown' | 'keyup', code: string) => document.dispatchEvent(new KeyboardEvent(type, { code }));
const heading = (v: THREE.Vector3) => v.toArray().map((n) => Math.round(n * 1000) / 1000 + 0);

let camera: THREE.PerspectiveCamera;
let controller: DesktopController;
beforeEach(() => {
  camera = new THREE.PerspectiveCamera();
  controller = new DesktopController(camera);
  document.body.requestPointerLock = vi.fn();
});
afterEach(() => controller.dispose());

describe('DesktopController', () => {
  it('turns WASD into a direction relative to where the camera faces', () => {
    key('keydown', 'KeyW');
    expect(heading(controller.direction())).toEqual([0, 0, -1]);
    key('keyup', 'KeyW');
    key('keydown', 'KeyD');
    expect(heading(controller.direction())).toEqual([1, 0, 0]);
    key('keydown', 'KeyW');
    expect(heading(controller.direction())).toEqual([1, 0, -1]);

    camera.rotation.y = Math.PI / 2; // facing -x
    camera.updateMatrixWorld();
    expect(heading(controller.direction())).toEqual([-1, 0, -1]);
  });

  it('keeps the direction level when the camera looks up or down', () => {
    camera.rotation.x = -1;
    camera.updateMatrixWorld();
    key('keydown', 'KeyW');
    const walk = controller.direction();
    expect(walk.y).toBe(0);
    expect(walk.z).toBeLessThan(0);
  });

  it('asks to jump for as long as Space is held, and ignores keys it does not own', () => {
    key('keydown', 'Space');
    key('keydown', 'KeyQ');
    expect(controller.wantsJump()).toBe(true);
    expect(controller.keys).toEqual({ Space: true });
    key('keyup', 'Space');
    expect(controller.wantsJump()).toBe(false);
  });

  it('requests pointer lock on a movement key only while it does not hold it', () => {
    key('keydown', 'KeyW');
    expect(document.body.requestPointerLock).toHaveBeenCalledOnce();
    controller.controls.isLocked = true;
    key('keydown', 'KeyW');
    expect(document.body.requestPointerLock).toHaveBeenCalledOnce();
    expect(controller.isLocked()).toBe(true);
  });

  it('setEnabled(false) drops held keys and stops listening until enabled again', () => {
    key('keydown', 'KeyW');
    controller.setEnabled(false);
    expect(heading(controller.direction())).toEqual([0, 0, 0]);
    key('keydown', 'KeyW');
    expect(heading(controller.direction())).toEqual([0, 0, 0]);
    controller.setEnabled(true);
    key('keydown', 'KeyW');
    expect(heading(controller.direction())).toEqual([0, 0, -1]);
  });

  it('dispose() stops listening to the keyboard', () => {
    controller.dispose();
    key('keydown', 'KeyW');
    expect(controller.keys).toEqual({});
  });
});

describe('DesktopController look smoothing', () => {
  const yaw = (c: THREE.Camera) => new THREE.Euler().setFromQuaternion(c.quaternion, 'YXZ').y;
  // One clock for performance.now() and the events' timeStamp, as in a browser.
  let clock = 0;
  beforeEach(() => {
    clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
  });
  afterEach(() => vi.restoreAllMocks());
  // jsdom's MouseEvent takes no movementX in its init: set it on the event.
  const move = (x: number, y = 0) => {
    const event = new MouseEvent('mousemove');
    Object.defineProperties(event, { movementX: { value: x }, movementY: { value: y }, timeStamp: { value: clock } });
    document.dispatchEvent(event);
  };

  /** The worst frame's turn against the steady one, for a mouse reporting 4 counts every 8 ms at 60 Hz. */
  const unevenness = (ctl: DesktopController) => {
    ctl.controls.isLocked = true;
    const steps: number[] = [];
    let last = yaw(ctl.camera);
    let nextFrame = 1000 / 60;
    for (clock = 1; clock <= 2000; clock++) {
      if (clock % 8 === 0) move(4);
      if (clock >= nextFrame) {
        nextFrame += 1000 / 60;
        ctl.update(1 / 60);
        steps.push(Math.abs(yaw(ctl.camera) - last));
        last = yaw(ctl.camera);
      }
    }
    const steady = steps.slice(10);
    const mean = steady.reduce((a, b) => a + b, 0) / steady.length;
    return Math.max(...steady.map((s) => Math.abs(s / mean - 1)));
  };

  it('turns on every mouse event without it, as before', () => {
    controller.controls.isLocked = true;
    move(100);
    expect(yaw(camera)).toBeCloseTo(-0.2, 5);
  });

  it('with it, turns on the next frame by all the mouse asked, and no further', () => {
    const smooth = new DesktopController(new THREE.PerspectiveCamera(), { lookSmoothing: 0.012 });
    smooth.controls.isLocked = true;
    move(100, 50);
    expect(yaw(smooth.camera)).toBe(0);
    clock = 17;
    smooth.update(1 / 60);
    const look = new THREE.Euler().setFromQuaternion(smooth.camera.quaternion, 'YXZ');
    expect(look.y).toBeCloseTo(-0.2, 5);
    expect(look.x).toBeCloseTo(-0.1, 5);
    clock = 200;
    smooth.update(1 / 60);
    expect(yaw(smooth.camera)).toBeCloseTo(-0.2, 5);
    smooth.dispose();
  });

  it('turns evenly frame to frame where turning on each event does not', () => {
    // 125 Hz reports at 60 Hz frames: 2 or 3 reports a frame.
    const raw = unevenness(new DesktopController(new THREE.PerspectiveCamera()));
    const smooth = new DesktopController(new THREE.PerspectiveCamera(), { lookSmoothing: 0.012 });
    const even = unevenness(smooth);
    expect(raw).toBeGreaterThan(0.3);
    expect(even).toBeLessThan(0.05);
    smooth.dispose();
  });

  it('ignores the mouse while the pointer is not locked, and never looks past straight up', () => {
    const smooth = new DesktopController(new THREE.PerspectiveCamera(), { lookSmoothing: 0.012 });
    move(500);
    clock = 50;
    smooth.update(1 / 60);
    expect(yaw(smooth.camera)).toBe(0);
    smooth.controls.isLocked = true;
    move(0, -100000);
    clock = 100;
    smooth.update(1 / 60);
    expect(new THREE.Euler().setFromQuaternion(smooth.camera.quaternion, 'YXZ').x).toBeCloseTo(Math.PI / 2, 5);
    smooth.dispose();
  });
});
