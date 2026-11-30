import * as THREE from 'three';

export interface WorldLabelOptions {
  /**
   * Makes the card turn to the camera, like a health bar, instead of staying fixed in the world.
   * It only turns when `faceCamera()` is called, every frame.
   */
  billboard?: boolean;
  /** Colour of the card's face, behind the text. Default a mid grey. */
  face?: number;
  /** Colour of the card's edge. Default a dark slate. */
  side?: number;
}

// Scratch quaternions for the per-frame billboard orient (avoid allocating each frame).
const _camQuat = new THREE.Quaternion();
const _parentQuat = new THREE.Quaternion();

// A centred rounded-rectangle Shape, w×h with corner radius r — the profile the card is extruded from.
function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/**
 * A label in the scene shaped as a thin rounded card, which walls hide like any other object.
 * Draw on `ctx`, a transparent canvas of `px` pixels laid over a card of `size` world units, then
 * call `flush()`. Add `mesh` under your entity and position it.
 *
 * By default it is a fixed sign, readable from both sides. With `billboard: true` and a call to
 * `faceCamera(camera)` every frame, it stays turned to the viewer.
 */
export class WorldLabel {
  readonly mesh: THREE.Group;
  /** Draw the label's content here, then call `flush()`. */
  readonly ctx: CanvasRenderingContext2D;
  /** Canvas width, in pixels. */
  readonly w: number;
  /** Canvas height, in pixels. */
  readonly h: number;
  private billboard: boolean;
  private tex: THREE.CanvasTexture;
  private geometry: THREE.PlaneGeometry;
  private material: THREE.MeshBasicMaterial;
  private cardGeo: THREE.ExtrudeGeometry;
  private faceMat: THREE.MeshStandardMaterial;
  private sideMat: THREE.MeshStandardMaterial;

  constructor(px: [number, number], size: [number, number], opts: WorldLabelOptions = {}) {
    [this.w, this.h] = px;
    this.billboard = opts.billboard ?? false;
    const [sw, sh] = size;
    const canvas = document.createElement('canvas');
    canvas.width = this.w;
    canvas.height = this.h;
    this.ctx = canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(canvas);
    this.tex.anisotropy = 4; // crisper text at grazing angles
    // Text/content only, unlit so lighting can't wash it out. alphaTest (opaque pass) so it draws
    // deterministically over the card's front face without transparency-sort flicker.
    this.material = new THREE.MeshBasicMaterial({ map: this.tex, alphaTest: 0.5 });
    this.geometry = new THREE.PlaneGeometry(sw, sh);
    this.mesh = new THREE.Group();

    // The card body: the rounded panel extruded a little for thickness. Flat front (no bevel), so it's
    // a card with straight sides, not a puffy bubble. ExtrudeGeometry groups the flat caps (index 0)
    // separately from the side walls (index 1), so a two-material mesh gives a grey face with dark
    // surrounding sides. Faint emissive keeps each reading as a consistent colour in any lighting.
    const r = Math.min(sh * 0.28, sw * 0.28);
    this.cardGeo = new THREE.ExtrudeGeometry(roundedRectShape(sw, sh, r), {
      depth: sh * 0.15, bevelEnabled: false, curveSegments: 12,
    });
    this.cardGeo.center();
    this.cardGeo.computeBoundingBox();
    const frontZ = this.cardGeo.boundingBox!.max.z;
    const face = opts.face ?? 0x4c4c56;
    const side = opts.side ?? 0x14141c;
    this.faceMat = new THREE.MeshStandardMaterial({
      color: face, roughness: 0.5, metalness: 0.05, emissive: face, emissiveIntensity: 0.35,
    });
    this.sideMat = new THREE.MeshStandardMaterial({
      color: side, roughness: 0.5, metalness: 0.05, emissive: side, emissiveIntensity: 0.4,
    });
    this.mesh.add(new THREE.Mesh(this.cardGeo, [this.faceMat, this.sideMat]));

    // The text/content panel(s), sitting just proud of the card's front face. A billboard only ever
    // shows its front (it's re-aimed at the camera); a fixed sign gets a back panel too.
    const front = new THREE.Mesh(this.geometry, this.material);
    front.position.z = frontZ + 0.003;
    this.mesh.add(front);
    if (!this.billboard) {
      const back = new THREE.Mesh(this.geometry, this.material);
      back.rotation.y = Math.PI;
      back.position.z = -(frontZ + 0.003);
      this.mesh.add(back);
    }
  }

  /** Turns a `billboard` label flat-on to the camera, however its parent is rotated. Does nothing to a fixed sign. */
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

  /** Begins a rounded-rectangle path on `ctx`, to fill or stroke. */
  roundRect(x: number, y: number, w: number, h: number, r: number) {
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, w, h, r);
  }

  /** Shows what has been drawn on `ctx` since the last call. */
  flush() { this.tex.needsUpdate = true; }

  dispose() {
    this.tex.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.cardGeo.dispose();
    this.faceMat.dispose();
    this.sideMat.dispose();
  }
}
