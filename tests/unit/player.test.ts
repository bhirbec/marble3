import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Box } from '../../src/object';
import { Player, type PlayerInput, type PlayerOptions } from '../../src/player';
import { DesktopController } from '../../src/player/desktop-controller';
import { MobileController } from '../../src/player/mobile-controller';
import { createWorld, type World } from './world';

const FLOOR_TOP = 0.5;
const FORWARD = new THREE.Vector3(0, 0, -1);

/** An input source that is captured and idle unless told otherwise. */
const input = (over: Partial<PlayerInput> = {}): PlayerInput => ({
  enabled: true,
  isLocked: () => true,
  lock: vi.fn(),
  update: vi.fn(),
  wantsJump: () => false,
  direction: () => new THREE.Vector3(),
  dispose: vi.fn(),
  ...over,
});

let w: World;
beforeEach(() => {
  w = createWorld();
  w.add(new Box({ width: 40, height: 1, depth: 40, mass: 0 }));
});
afterEach(() => w.dispose());

/** A player standing on the floor at the origin, driven by `source`. */
const stand = (source: PlayerInput, options: Partial<PlayerOptions> = {}) => {
  const player = new Player({ camera: new THREE.PerspectiveCamera(), forceTouch: false, ...options });
  player.inputController.dispose();
  player.inputController = source;
  player.position = new THREE.Vector3(0, 2, 0);
  w.add(player);
  w.step(60);
  return player;
};

describe('Player', () => {
  it('takes touch or desktop controls from forceTouch', () => {
    const camera = new THREE.PerspectiveCamera();
    const desktop = new Player({ camera, forceTouch: false });
    const touch = new Player({ camera, forceTouch: true });
    expect(desktop.inputController).toBeInstanceOf(DesktopController);
    expect(touch.inputController).toBeInstanceOf(MobileController);
    desktop.dispose();
    touch.dispose();
  });

  it('takes its size, eye height and step from its options', () => {
    const player = new Player({ camera: new THREE.PerspectiveCamera(), forceTouch: false, radius: 1, height: 6, eyeHeight: 5.5, stepHeight: 0.8, jumpSpeed: 9 });
    player.inputController.dispose();
    player.inputController = input();
    player.position = new THREE.Vector3(0, 5, 0);
    w.add(player);
    w.step(90);
    expect(player.controller.grounded).toBe(true);
    expect(player.three.position.y - FLOOR_TOP).toBeCloseTo(3, 1);
    expect(player.camera.position.y - FLOOR_TOP).toBeCloseTo(5.5, 1);
    expect(player.controller.stepHeight).toBe(0.8);
    expect(player.controller.jumpSpeed).toBe(9);
  });

  it('carries the camera two units above the floor it stands on', () => {
    const player = stand(input());
    expect(player.controller.grounded).toBe(true);
    expect(player.camera.position.y - FLOOR_TOP).toBeCloseTo(2, 1);
    expect(player.camera.position.x).toBe(player.three.position.x);
  });

  it('walks where its input points at walkSpeed, however short the vector', () => {
    const player = stand(input({ direction: () => FORWARD.clone().multiplyScalar(0.2) }));
    const from = player.position.z;
    w.step(60);
    expect(from - player.position.z).toBeGreaterThan(5.5);
    expect(from - player.position.z).toBeLessThan(6.1);
  });

  it('stands still while its input is not captured', () => {
    const source = input({ isLocked: () => false, direction: () => FORWARD.clone(), wantsJump: () => true });
    const player = stand(source);
    w.step(60);
    expect(player.position.z).toBeCloseTo(0, 3);
    expect(player.controller.grounded).toBe(true);
    expect(source.update).not.toHaveBeenCalled();
  });

  it('jumps when its input asks', () => {
    let jump = false;
    const player = stand(input({ wantsJump: () => jump }));
    const rest = player.position.y;
    jump = true;
    w.step(1);
    jump = false;
    w.step(15);
    expect(player.position.y).toBeGreaterThan(rest + 0.5);
  });

  it('turns its body with the yaw of the camera alone', () => {
    const player = stand(input());
    player.camera.rotation.set(0.4, 1.2, 0, 'YXZ');
    w.step(1);
    expect(player.three.rotation.y).toBeCloseTo(1.2, 5);
    expect(player.three.rotation.x).toBe(0);
  });

  it('returns to where it first landed after falling off the world', () => {
    const player = stand(input());
    player.position = new THREE.Vector3(100, 2, 100);
    w.step(170);
    // Far below the floor it left, it reappears above its first landing spot and drops back in.
    expect(player.position.y).toBeGreaterThan(FLOOR_TOP);
    w.step(120);
    expect(player.controller.grounded).toBe(true);
    expect(Math.hypot(player.position.x, player.position.z)).toBeLessThan(0.01);
  });

  it('lets ground lower than its landing spot by less than fallReset be walked on', () => {
    const player = stand(input(), { fallReset: 60 });
    // A ledge 40 below the floor: past the default 30, inside this player's 60.
    w.add(new Box({ width: 10, height: 1, depth: 10, mass: 0, position: new THREE.Vector3(100, -40, 100) }));
    player.position = new THREE.Vector3(100, -37, 100);
    w.step(120);
    expect(player.controller.grounded).toBe(true);
    expect(player.position.x).toBeCloseTo(100, 1);
  });

  it('dispose() releases its input source', () => {
    const source = input();
    const player = stand(source);
    w.remove(player);
    expect(source.dispose).toHaveBeenCalledOnce();
  });
});
