import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SpeechBubble } from '../../src/bubble';
import { Crosshair, LookAtCursor, type Interactable } from '../../src/cursor';
import { Box } from '../../src/object';
import { raycastFromCamera } from '../../src/physics';
import type { Player } from '../../src/player';
import { createWorld, type World } from './world';

/** A unit box 3 m in front of a camera at the origin: its near face is 2.5 m away. */
class Door extends Box implements Interactable {
  interactRange = 5;
  onCursorEnter = vi.fn();
  onCursorLeave = vi.fn();
  onCursorSelect = vi.fn();

  constructor(z = -3) {
    super({ mass: 0 });
    this.position = new THREE.Vector3(0, 0, z);
  }
}

const press = (target: EventTarget = document, button = 0) =>
  target.dispatchEvent(new MouseEvent('mousedown', { button, bubbles: true }));

let w: World;
let camera: THREE.PerspectiveCamera;
beforeEach(() => {
  w = createWorld();
  camera = new THREE.PerspectiveCamera();
});
afterEach(() => w.dispose());

describe('raycastFromCamera', () => {
  it('finds what the camera looks at, and where the ray ends when nothing is in the way', () => {
    const door = w.add(new Door());
    const seen = raycastFromCamera(camera, w.world, 100);
    expect(seen.collision!.entityId).toBe(door.id);
    expect(seen.collision!.distance).toBeCloseTo(2.5, 5);
    expect(seen.end.toArray()).toEqual([0, 0, -100]);

    camera.rotation.y = Math.PI; // turn round
    expect(raycastFromCamera(camera, w.world, 100).collision).toBeNull();
  });
});

describe('Crosshair', () => {
  it('is red while the camera looks at a body', () => {
    w.add(new Door());
    const crosshair = w.add(new Crosshair(camera));
    const el = document.querySelector<HTMLElement>('[data-testid="shooter-crosshair"]')!;
    w.step();
    expect(el.style.color).toBe('rgb(255, 0, 0)');
    camera.rotation.y = Math.PI;
    w.step();
    expect(el.style.color).toBe('rgb(255, 255, 255)');
    w.remove(crosshair);
    expect(document.querySelector('[data-testid="shooter-crosshair"]')).toBeNull();
  });
});

describe('LookAtCursor', () => {
  let player: Player;
  let cursor: LookAtCursor;
  let lock: ReturnType<typeof vi.fn>;
  let underCrosshair: Element | null;
  const ring = () => document.querySelector<HTMLElement>('[data-testid="crosshair"]')!;

  beforeEach(() => {
    lock = vi.fn();
    player = { camera, inputController: { enabled: true, lock } } as unknown as Player;
    // jsdom has no layout, so what sits under the screen centre is whatever the test says.
    underCrosshair = null;
    document.elementFromPoint = () => underCrosshair;
    cursor = w.add(new LookAtCursor(player));
  });

  it('focuses the interactable it looks at, once, and leaves it when the aim moves off', () => {
    const door = w.add(new Door());
    w.step(2);
    expect(door.onCursorEnter).toHaveBeenCalledOnce();
    expect(ring().style.width).toBe('22px');

    camera.rotation.y = Math.PI;
    w.step();
    expect(door.onCursorLeave).toHaveBeenCalledOnce();
    expect(ring().style.width).toBe('10px');
  });

  it('does not reach past interactRange, or through a body in front', () => {
    const far = w.add(new Door());
    far.interactRange = 2;
    w.step();
    expect(far.onCursorEnter).not.toHaveBeenCalled();

    far.interactRange = 5;
    const wall = new Box({ mass: 0 });
    wall.position = new THREE.Vector3(0, 0, -1.5);
    w.add(wall);
    w.step();
    expect(far.onCursorEnter).not.toHaveBeenCalled();
  });

  it('a left click selects what is focused, handing it the player', () => {
    const door = w.add(new Door());
    w.step();
    press(document, 2);
    expect(door.onCursorSelect).not.toHaveBeenCalled();
    press();
    expect(door.onCursorSelect).toHaveBeenCalledExactlyOnceWith(player);
    expect(lock).not.toHaveBeenCalled();
  });

  it('a click on the bare canvas asks for pointer lock; one on page chrome does not', () => {
    const canvas = document.body.appendChild(document.createElement('canvas'));
    const chrome = document.body.appendChild(document.createElement('button'));
    w.step();
    press(chrome);
    expect(lock).not.toHaveBeenCalled();
    press(canvas);
    expect(lock).toHaveBeenCalledOnce();
    canvas.remove();
    chrome.remove();
  });

  it('aims at a speech-bubble choice under the crosshair, and a click picks it', () => {
    const picked = vi.fn();
    const bubble = new SpeechBubble({ interactive: true }).setChoices('Open?', ['yes', 'no'], picked);
    document.body.appendChild(bubble.object.element);
    underCrosshair = bubble.object.element.querySelectorAll('[data-bubble-option]')[1];
    w.step();
    expect(ring().style.width).toBe('22px');
    press();
    expect(picked).toHaveBeenCalledExactlyOnceWith('no');
    bubble.object.element.remove();
  });

  it('setActive(false) leaves the focused entity, hides the ring and ignores clicks', () => {
    const door = w.add(new Door());
    w.step();
    cursor.setActive(false);
    expect(door.onCursorLeave).toHaveBeenCalledOnce();
    expect(ring().style.display).toBe('none');
    w.step();
    press();
    expect(door.onCursorEnter).toHaveBeenCalledOnce();
    expect(door.onCursorSelect).not.toHaveBeenCalled();
  });

  it('dispose() removes the ring and stops answering clicks', () => {
    const door = w.add(new Door());
    w.step();
    w.remove(cursor);
    expect(ring()).toBeNull();
    press();
    expect(door.onCursorSelect).not.toHaveBeenCalled();
  });
});
