import * as THREE from 'three';

/* Shared billboard-label primitives — the "ghostly floating outlined text" that several worlds
   (molecules / space / tasks) hang above their exhibits. This is the transparent-sprite variant;
   for the opaque extruded card, use WorldLabel (which owns the same faceCamera math). Extracting
   these here removes 3 copy-pasted `faceCamera` + `textTexture` helpers. */

// Scratch quaternions for the per-frame billboard orient (avoid allocating each frame).
const _camQ = new THREE.Quaternion();
const _parentQ = new THREE.Quaternion();

// Orient a child object to face the camera (screen-aligned), compensating for its parent's rotation
// so it stays flat-on regardless of how the parent is turned.
export function faceCamera(obj: THREE.Object3D, camera: THREE.Camera): void {
  camera.getWorldQuaternion(_camQ);
  const parent = obj.parent;
  if (parent) {
    parent.getWorldQuaternion(_parentQ);
    obj.quaternion.copy(_parentQ.invert()).multiply(_camQ);
  } else {
    obj.quaternion.copy(_camQ);
  }
}

export interface OutlinedTextOptions {
  width?: number;      // canvas px (default 512)
  height?: number;     // canvas px (default 128)
  font?: string;       // default '700 62px system-ui, sans-serif'
  fill?: string;       // text colour (default white)
  outline?: string;    // stroke colour (default soft dark)
  lineWidth?: number;  // stroke width (default 8)
}

// White (outlined) text on a transparent canvas → CanvasTexture. The dark outline lets it read over
// bright or busy backgrounds. Draw richer content yourself if you need more than a single line.
export function outlinedTextTexture(text: string, opts: OutlinedTextOptions = {}): THREE.CanvasTexture {
  const width = opts.width ?? 512;
  const height = opts.height ?? 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d')!;
  c.font = opts.font ?? '700 62px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = opts.lineWidth ?? 8;
  c.strokeStyle = opts.outline ?? 'rgba(0,0,0,0.55)';
  c.strokeText(text, width / 2, height / 2 + 4);
  c.fillStyle = opts.fill ?? '#ffffff';
  c.fillText(text, width / 2, height / 2 + 4);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

export interface BillboardLabelOptions {
  depthTest?: boolean;   // default true; false → always draws on top (e.g. dense task-galaxy labels)
  renderOrder?: number;  // default 0; raise to draw after other transparent objects
}

/* A transparent, unlit text sprite: a PlaneGeometry showing a CanvasTexture, billboarded to the
   camera each frame. Add `mesh` under the owner and position it; call faceCamera(camera) from the
   owner's update(). Opacity/scale are exposed for distance fades. Owns + disposes its texture. */
export class BillboardLabel {
  readonly mesh: THREE.Mesh;
  private geo: THREE.PlaneGeometry;
  private mat: THREE.MeshBasicMaterial;
  private tex: THREE.CanvasTexture;

  constructor(texture: THREE.CanvasTexture, size: [number, number], opts: BillboardLabelOptions = {}) {
    this.tex = texture;
    this.mat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      depthTest: opts.depthTest ?? true,
    });
    this.geo = new THREE.PlaneGeometry(size[0], size[1]);
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    if (opts.renderOrder) this.mesh.renderOrder = opts.renderOrder;
  }

  faceCamera(camera: THREE.Camera): void { faceCamera(this.mesh, camera); }
  setOpacity(o: number): void { this.mat.opacity = o; }
  setScale(s: number): void { this.mesh.scale.setScalar(s); }
  setVisible(v: boolean): void { this.mesh.visible = v; }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}
