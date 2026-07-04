import * as THREE from 'three';

/* A text panel that lives IN the 3D scene as a flat, fixed-orientation plane — a sign on a wall, NOT
   a billboard. It does not turn to face the camera, so it foreshortens with perspective as you move
   around it, and the depth buffer occludes it behind walls. Draw whatever you want on `ctx` (a
   px[0]×px[1] canvas), then call flush(); the plane is `size` world units. Add `mesh` under the
   owner's group, then position + rotate it to sit on (or above) the surface it labels. */
export class WorldLabel {
  readonly mesh: THREE.Mesh;
  readonly ctx: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;
  private tex: THREE.CanvasTexture;

  constructor(px: [number, number], size: [number, number]) {
    [this.w, this.h] = px;
    const canvas = document.createElement('canvas');
    canvas.width = this.w;
    canvas.height = this.h;
    this.ctx = canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(canvas);
    this.tex.anisotropy = 4; // crisper at grazing angles
    // Unlit so lighting can't wash out the text. depthTest (default true) → occluded by walls in
    // front; depthWrite false → the transparent panel doesn't clobber the depth buffer for things
    // behind it. DoubleSide so it stays readable if you walk around to the back.
    const material = new THREE.MeshBasicMaterial({
      map: this.tex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), material);
  }

  // Rounded-rect helper for backgrounds/bars.
  roundRect(x: number, y: number, w: number, h: number, r: number) {
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, w, h, r);
  }

  // Push canvas edits to the GPU.
  flush() { this.tex.needsUpdate = true; }

  dispose() {
    this.tex.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
