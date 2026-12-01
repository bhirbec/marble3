import * as THREE from 'three';
import type { FPS } from '../index';
import { GraphicEntity } from '../entity';
import { raycastFromCamera } from '../physics';
import { applyStyles } from '../style';

// The reticle is an inline SVG: a group rotated 45° holding four tapered ticks. Fill is
// `currentColor`, so tinting is a single `color` write on the container. The container is sized
// in `vh` so it scales with the window, and the SVG fills it: an SVG smaller than its box would
// anchor top-left and pull the crosshair off-centre.
const RETICLE_VH = 6.7;
const RETICLE_SVG = `
<svg viewBox="0 0 100 100" width="100%" height="100%" fill="currentColor" style="display:block">
  <g transform="rotate(45 50 50)">
    <polygon points="49.5,45 50.5,45 52,25 48,25" transform="rotate(0 50 50)"/>
    <polygon points="49.5,45 50.5,45 52,25 48,25" transform="rotate(90 50 50)"/>
    <polygon points="49.5,45 50.5,45 52,25 48,25" transform="rotate(180 50 50)"/>
    <polygon points="49.5,45 50.5,45 52,25 48,25" transform="rotate(270 50 50)"/>
  </g>
</svg>`;

/**
 * A shooter's reticle in the middle of the screen, red while the camera looks at any body. It
 * draws nothing in the scene; add it to the `FPS` so that it is updated every frame.
 */
export class Crosshair extends GraphicEntity {
  private camera: THREE.Camera;
  private el: HTMLElement;
  private lastHit?: boolean;

  constructor(camera: THREE.Camera) {
    super();
    this.camera = camera;

    this.el = document.createElement('div');
    this.el.setAttribute('data-testid', 'shooter-crosshair');
    this.el.innerHTML = RETICLE_SVG;
    applyStyles(this.el, {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: `${RETICLE_VH}vh`,
      height: `${RETICLE_VH}vh`,
      transform: 'translate(-50%, -50%)',
      color: '#fff', // reticle fill (currentColor); flips to red on hit
      pointerEvents: 'none',
      zIndex: '140',
    });
    document.body.appendChild(this.el);
  }

  update(_delta: number, engine?: FPS): void {
    if (!engine) return;
    const { collision } = raycastFromCamera(this.camera, engine.world);
    const hit = collision !== null;
    if (hit !== this.lastHit) { // only rewrite the tint when the hit state changes
      this.lastHit = hit;
      this.el.style.color = hit ? '#ff0000' : '#fff';
    }
  }

  dispose() {
    this.el.remove();
    super.dispose();
  }
}
