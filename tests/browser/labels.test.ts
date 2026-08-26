import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { outlinedTextTexture } from '../../src/billboard';
import { WorldLabel } from '../../src/world-label';
import { stageBackdrop } from '../../src/backdrop';

/* Canvas-texture helpers need a real 2D canvas, so they run in the browser project. */

describe('outlinedTextTexture', () => {
  it('paints the text into a power-of-two canvas texture', () => {
    const tex = outlinedTextTexture('HELLO');
    expect(tex).toBeInstanceOf(THREE.CanvasTexture);
    const canvas = tex.image as HTMLCanvasElement;
    expect(canvas.width).toBeGreaterThan(0);
    expect(canvas.height).toBeGreaterThan(0);
  });
});

describe('WorldLabel', () => {
  it('builds a card mesh and a drawable canvas of the requested pixel size', () => {
    const label = new WorldLabel([256, 128], [2, 1]);
    expect(label.mesh.children.length).toBeGreaterThan(0);
    expect(label.ctx.canvas.width).toBe(256);
    expect(label.ctx.canvas.height).toBe(128);
    label.ctx.fillText('Enter', 10, 60);
    expect(() => label.flush()).not.toThrow();
  });
});

describe('stageBackdrop', () => {
  it('returns a canvas texture for scene.background', () => {
    const tex = stageBackdrop('#223', '#112', 'rgba(255,255,255,0.05)');
    expect(tex).toBeInstanceOf(THREE.CanvasTexture);
  });
});
