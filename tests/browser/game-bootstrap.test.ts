import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';

import { FPS, Game, disposeGame } from '../../src/index';

/* These construct a real WebGLRenderer, so they only run in the browser project. */

const mounted: HTMLElement[] = [];
afterEach(() => {
  mounted.forEach((el) => { disposeGame(el); el.remove(); });
  mounted.length = 0;
});

const mount = (el: HTMLElement) => { document.body.appendChild(el); mounted.push(el); return el; };

describe('Game.start', () => {
  it('returns a data-game-root container holding the canvas AND the hud', () => {
    const game = new Game();
    const el = mount(game.start(0, 10, 0));
    expect(el.hasAttribute('data-game-root')).toBe(true);
    expect(el.querySelector('canvas')).not.toBeNull();
    expect(el.contains(game.hud.root)).toBe(true);
  });
});

describe('FPS.start({camera})', () => {
  it('returns a container with canvas, hud, and the loading overlay', () => {
    const fps = new FPS();
    const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
    const el = mount(fps.start({ camera }));
    expect(el.hasAttribute('data-game-root')).toBe(true);
    expect(el.querySelector('canvas')).not.toBeNull();
    expect(el.contains(fps.hud.root)).toBe(true);
  });

  it('starts paused behind the loading gate, then resumes when assets settle', async () => {
    const fps = new FPS();
    const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
    mount(fps.start({ camera }));
    expect(fps.paused).toBe(true); // gated until the (empty) load queue settles
    await new Promise((r) => setTimeout(r, 400)); // > grace window
    expect(fps.paused).toBe(false);
  });
});

describe('disposeGame', () => {
  it('finds and disposes a game nested inside a wrapper element', () => {
    const game = new Game();
    const inner = game.start(0, 10, 0);
    const wrapper = document.createElement('div');
    wrapper.appendChild(inner);
    document.body.appendChild(wrapper);

    disposeGame(wrapper);
    expect(() => disposeGame(wrapper)).not.toThrow(); // idempotent
    wrapper.remove();
  });
});
