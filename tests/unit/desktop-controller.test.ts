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
