import type { FPS } from '../index';
import { raycastFromCamera } from '../physics';
import { BaseCursor } from './base-cursor';

const red = [1, 0, 0];
const white = [1, 1, 1];

export class Crosshair extends BaseCursor {
  private lastHit?: boolean;

  draw(context2d: CanvasRenderingContext2D, size: number) {
    // Set initial style settings
    context2d.fillStyle = "#FFFFFF";
    context2d.lineWidth = 5;

    // Initial translation and rotation
    context2d.translate(size / 2, size / 2);
    context2d.rotate(Math.PI / 4);
    context2d.translate(-size / 2, -size / 2);

    // Draw crosshair segments
    for (let i = 0; i < 4; ++i) {
      context2d.beginPath();
      context2d.moveTo(size * 0.495, size * 0.45);
      context2d.lineTo(size * 0.505, size * 0.45);
      context2d.lineTo(size * 0.52, size * 0.25);
      context2d.lineTo(size * 0.48, size * 0.25);
      context2d.closePath();
      context2d.fill();
      context2d.translate(size / 2, size / 2);
      context2d.rotate(Math.PI / 2);
      context2d.translate(-size / 2, -size / 2);
    }
  }

  update(_delta: number, engine?: FPS) {
    if (!engine) return null;
    const { collision } = raycastFromCamera(this.camera, engine.world);
    const hit = collision !== null;
    if (hit !== this.lastHit) { // only rewrite the tint when the hit state changes
      this.lastHit = hit;
      const color = hit ? red : white;
      this.sprite.material.color.setRGB(color[0], color[1], color[2]);
    }
    return null;
  }
};
