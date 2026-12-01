import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MobileController } from '../../src/player/mobile-controller';

/** One finger's touch event; jsdom has no Touch constructor, so the list is attached by hand. */
const touch = (target: EventTarget, type: string, x: number, y: number, identifier = 1) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'changedTouches', { value: [{ identifier, clientX: x, clientY: y }] });
  target.dispatchEvent(event);
  return event;
};
const heading = (v: THREE.Vector3) => v.toArray().map((n) => Math.round(n * 1000) / 1000 + 0);
const look = (camera: THREE.Camera) => new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');

let camera: THREE.PerspectiveCamera;
let controller: MobileController;
let stick: HTMLElement;
let jump: HTMLElement;
beforeEach(() => {
  camera = new THREE.PerspectiveCamera();
  controller = new MobileController(camera);
  stick = document.querySelector('[data-testid="stick-left"]')!;
  jump = document.querySelector('[data-testid="jump-btn"]')!;
});
afterEach(() => controller.dispose());

describe('MobileController', () => {
  it('puts a move stick and a jump button on the page, and takes them away on dispose', () => {
    expect(stick).not.toBeNull();
    expect(jump).not.toBeNull();
    controller.dispose();
    expect(document.querySelector('[data-testid="stick-left"]')).toBeNull();
    expect(document.querySelector('[data-testid="jump-btn"]')).toBeNull();
  });

  it('is captured whenever it is enabled: a touchscreen has no pointer lock to wait for', () => {
    expect(controller.isLocked()).toBe(true);
    controller.enabled = false;
    expect(controller.isLocked()).toBe(false);
  });

  // jsdom lays nothing out, so the stick's centre is the page origin.
  it('turns the stick into a camera-relative direction, full speed at its rim and no further', () => {
    touch(stick, 'touchstart', 0, -27.5);
    expect(heading(controller.direction())).toEqual([0, 0, -0.5]);
    touch(stick, 'touchmove', 400, 0);
    expect(heading(controller.direction())).toEqual([1, 0, 0]);
    touch(stick, 'touchend', 400, 0);
    expect(heading(controller.direction())).toEqual([0, 0, 0]);
  });

  it('turns a swipe into look, once, and stops short of straight up', () => {
    touch(document.body, 'touchstart', 100, 100);
    touch(document.body, 'touchmove', 150, 100);
    controller.update(0);
    expect(look(camera).y).toBeCloseTo(-0.25, 5);
    controller.update(0);
    expect(look(camera).y).toBeCloseTo(-0.25, 5);

    touch(document.body, 'touchmove', 150, -5000);
    controller.update(0);
    expect(look(camera).x).toBeCloseTo(Math.PI / 2 - 0.05, 5);
  });

  it('a drag is consumed, a tap is left for the click that selects', () => {
    expect(touch(document.body, 'touchstart', 10, 10).defaultPrevented).toBe(false);
    expect(touch(document.body, 'touchmove', 20, 10).defaultPrevented).toBe(true);
  });

  it('does not read a thumb on the stick or on a button as a look swipe', () => {
    const button = document.body.appendChild(document.createElement('button'));
    for (const [target, id] of [[stick, 1], [jump, 2], [button, 3]] as const) {
      touch(target, 'touchstart', 0, 0, id);
      touch(target, 'touchmove', 80, 0, id);
    }
    controller.update(0);
    expect(look(camera).y).toBeCloseTo(0, 5);
    button.remove();
  });

  it('jumps once per tap of the jump button', () => {
    expect(controller.wantsJump()).toBe(false);
    touch(jump, 'touchstart', 0, 0);
    expect(controller.wantsJump()).toBe(true);
    expect(controller.wantsJump()).toBe(false);
  });
});
