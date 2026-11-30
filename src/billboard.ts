import * as THREE from 'three';

/* Billboard labels: floating outlined text that faces the camera. For an opaque card that walls
   hide, see WorldLabel. */

// Scratch quaternions for the per-frame billboard orient (avoid allocating each frame).
const _camQ = new THREE.Quaternion();
const _parentQ = new THREE.Quaternion();

/** Turns `obj` flat-on to the camera, however its parent is rotated. Call it every frame. */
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
  /** Canvas width, in pixels. Default 512. */
  width?: number;
  /** Canvas height, in pixels. Default 128. */
  height?: number;
  /** A CSS font. Default `700 62px system-ui, sans-serif`. */
  font?: string;
  /** Text colour. Default white. */
  fill?: string;
  /** Outline colour. Default a soft dark. */
  outline?: string;
  /** Outline width, in pixels. Default 8. */
  lineWidth?: number;
}

/**
 * Draws one centred line of outlined text on a transparent canvas and returns it as a texture.
 * The outline keeps it readable over bright or busy backgrounds.
 */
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
  /** Default true. False draws the label over everything, whatever stands in front of it. */
  depthTest?: boolean;
  /** Default 0. Raise it to draw after other transparent objects. */
  renderOrder?: number;
}

/**
 * A flat, unlit, transparent label showing a canvas texture, `size` world units wide and tall.
 * Add `mesh` under your entity and call `faceCamera(camera)` from its `update()`. It takes
 * ownership of the texture: `dispose()` frees it with the rest.
 */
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
