import * as THREE from 'three';

/* A text panel that lives IN the 3D scene as a flat, fixed-orientation sign — a sign on a wall, NOT
   a billboard. It doesn't turn to face the camera, so it foreshortens with perspective as you move
   around it, and the depth buffer occludes it behind walls. Two back-to-back single-sided planes make
   it readable (never mirrored) from either side. Draw whatever you want on `ctx` (a px[0]×px[1]
   canvas), then call flush(); the plane is `size` world units. Add `mesh` under the owner's group and
   position it. */
export class WorldLabel {
  readonly mesh: THREE.Group;
  readonly ctx: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;
  private tex: THREE.CanvasTexture;
  private geometry: THREE.PlaneGeometry;
  private material: THREE.MeshBasicMaterial;

  constructor(px: [number, number], size: [number, number]) {
    [this.w, this.h] = px;
    const canvas = document.createElement('canvas');
    canvas.width = this.w;
    canvas.height = this.h;
    this.ctx = canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(canvas);
    this.tex.anisotropy = 4; // crisper at grazing angles
    // Unlit so scene lighting can't wash out the text. alphaTest (not blending) so the panel renders
    // in the OPAQUE pass: it writes depth and is drawn deterministically — occluded by walls in front,
    // but never winking on/off from transparency sort order (the way a blended panel does against the
    // transparent gate glass). Single-sided (FrontSide) so text never mirrors; the canvas' clear
    // pixels (rounded corners) are cut out by the alpha test.
    this.material = new THREE.MeshBasicMaterial({ map: this.tex, alphaTest: 0.5 });
    this.geometry = new THREE.PlaneGeometry(size[0], size[1]);
    // Two planes facing opposite ways: readable from both sides, never mirrored, and no back-face
    // ghosting through a transparent surface behind the sign.
    const front = new THREE.Mesh(this.geometry, this.material);
    const back = new THREE.Mesh(this.geometry, this.material);
    back.rotation.y = Math.PI;
    this.mesh = new THREE.Group();
    this.mesh.add(front, back);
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
    this.geometry.dispose();
    this.material.dispose();
  }
}
