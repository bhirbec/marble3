import * as THREE from 'three';

export interface WorldLabelOptions {
  // Turn to face the camera every frame (screen-aligned, like a health bar) instead of staying fixed
  // to the world. The owner must call faceCamera() from its own update() for this to take effect.
  billboard?: boolean;
}

// Scratch quaternions for the per-frame billboard orient (avoid allocating each frame).
const _camQuat = new THREE.Quaternion();
const _parentQuat = new THREE.Quaternion();

/* A text panel that lives IN the 3D scene: a flat plane textured from a canvas, occluded by walls.
   By default it's a fixed sign on a wall — it doesn't turn to face the camera, so it foreshortens with
   perspective as you move (two back-to-back single-sided planes keep it readable, never mirrored, from
   either side). Pass `{ billboard: true }` and call faceCamera(camera) each frame to make it track the
   camera instead (screen-aligned, e.g. an enemy health bar). Draw whatever you want on `ctx` (a
   px[0]×px[1] canvas), then call flush(); the plane is `size` world units. Add `mesh` under the owner's
   group and position it. */
export class WorldLabel {
  readonly mesh: THREE.Group;
  readonly ctx: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;
  private billboard: boolean;
  private tex: THREE.CanvasTexture;
  private geometry: THREE.PlaneGeometry;
  private material: THREE.MeshBasicMaterial;

  constructor(px: [number, number], size: [number, number], opts: WorldLabelOptions = {}) {
    [this.w, this.h] = px;
    this.billboard = opts.billboard ?? false;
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
    this.mesh = new THREE.Group();
    // A billboard only ever shows its front (it's re-aimed at the camera), so one plane suffices. A
    // fixed sign gets a second back-facing plane so it reads correctly from behind too.
    this.mesh.add(new THREE.Mesh(this.geometry, this.material));
    if (!this.billboard) {
      const back = new THREE.Mesh(this.geometry, this.material);
      back.rotation.y = Math.PI;
      this.mesh.add(back);
    }
  }

  /* Billboard mode only: orient the panel to face the camera this frame (screen-aligned). The owner
     calls this from its update(); a no-op for a fixed sign. Compensates for the owner's own rotation
     so the panel stays flat-on regardless of how its parent is turned. */
  faceCamera(camera: THREE.Camera) {
    if (!this.billboard) return;
    camera.getWorldQuaternion(_camQuat);
    const parent = this.mesh.parent;
    if (parent) {
      parent.getWorldQuaternion(_parentQuat);
      this.mesh.quaternion.copy(_parentQuat.invert()).multiply(_camQuat);
    } else {
      this.mesh.quaternion.copy(_camQuat);
    }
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
