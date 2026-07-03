import * as THREE from 'three';

import { GraphicEntity } from './entity';

/* An in-world video screen (F3): a solid TV — a thin dark box with an animated "MAOMI TV" feed on
   its front face. Ported from the #134 prototype: the feed is a CanvasTexture redrawn each frame in
   JS, so it animates everywhere with no video codec / autoplay / decode dependency (which is why it
   moves where a VideoTexture froze). A GraphicEntity (no physics); fps.update() ticks update().
   Swapping the CanvasTexture for a THREE.VideoTexture(<video>) is a drop-in once there's a real clip. */
export class VideoScreen extends GraphicEntity {
  private tex: THREE.CanvasTexture;
  private cvs: HTMLCanvasElement;
  private c2d: CanvasRenderingContext2D;
  private frame = 0;
  private title: string;
  private subtitle: string;

  constructor(opts: { width?: number; height?: number; depth?: number; title?: string; subtitle?: string } = {}) {
    super();
    const w = opts.width ?? 4.4;
    const h = opts.height ?? 2.6;
    const depth = opts.depth ?? 0.12; // thin TV body

    this.title = opts.title ?? '▶ MAOMI TV';
    this.subtitle = opts.subtitle ?? 'bonjour · learn French · live'; // '' → title only
    this.cvs = document.createElement('canvas');
    this.cvs.width = 512;
    this.cvs.height = 300;
    this.c2d = this.cvs.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.cvs);

    // Solid TV body (a thin dark box) so it's a real object from any side, + the feed panel just
    // proud of the front (+z) face, leaving a dark bezel border.
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.3, h + 0.3, depth),
      new THREE.MeshStandardMaterial({ color: 0x0a0a10 }),
    );
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: this.tex }),
    );
    panel.position.z = depth / 2 + 0.01;
    this.three.add(body, panel);
    this.draw();
  }

  private draw() {
    const c = this.c2d, W = this.cvs.width, H = this.cvs.height, f = this.frame;
    c.fillStyle = `hsl(${(f * 1.5) % 360}, 55%, 16%)`;
    c.fillRect(0, 0, W, H);
    // a bar sweeping across, so it's obviously moving
    const x = ((f * 4) % (W + 160)) - 160;
    c.fillStyle = 'rgba(90,209,255,0.85)';
    c.fillRect(x, 0, 160, H);
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.font = 'bold 44px system-ui, sans-serif';
    c.fillText(this.title, W / 2, this.subtitle ? H / 2 - 4 : H / 2 + 12);
    if (this.subtitle) {
      c.font = '600 22px system-ui, sans-serif';
      c.fillText(this.subtitle, W / 2, H / 2 + 36);
    }
    this.tex.needsUpdate = true;
  }

  update() {
    this.frame++;
    if (this.frame % 2 === 0) this.draw(); // ~30fps
  }

  dispose() {
    if (this.disposed) return;
    this.tex.dispose();
    super.dispose();
  }
}
