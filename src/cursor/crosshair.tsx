import * as THREE from 'three';
import type { FPS } from '../index';
import { GraphicEntity } from '../entity';
import { raycastFromCamera } from '../physics';
import { applyStyles } from '../style';

// A shooter-style reticle: a screen-centered DOM overlay (like LookAtCursor) that tints red when
// the camera ray hits something. It's a GraphicEntity only so its update() ticks via the engine
// loop (its `three` group stays empty) — it renders nothing in 3D.
//
// The reticle is an inline SVG reproducing the old canvas drawing exactly: a group rotated 45°,
// holding four tapered ticks at 0/90/180/270°. Fill is `currentColor`, so tinting is a single
// `color` write on the container.
//
// Size: the old THREE.Sprite reticle was a scale-1 sprite at z=-8 in front of the 70° camera →
// it filled 1/(2·8·tan35°) ≈ 8.9% of the viewport height and scaled with the window. We dial it
// down to 6.7vh (≈75% of that) by preference. Sizing the container in `vh` keeps that
// responsiveness; the SVG fills the container (100%) so the reticle stays dead-centered — shrinking
// the SVG inside a larger box would anchor it top-left and pull the crosshair off-center.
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
};
