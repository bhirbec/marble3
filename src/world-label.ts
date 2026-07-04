import * as THREE from 'three';

export interface WorldLabelOptions {
  // Turn to face the camera every frame (screen-aligned, like a health bar) instead of staying fixed
  // to the world. The owner must call faceCamera() from its own update() for this to take effect.
  billboard?: boolean;
  // Colour of the 3D plaque behind the text (its beveled, light-catching body). Defaults to a dark
  // slate that matches the text panels' own backgrounds.
  background?: number;
}

// Scratch quaternions for the per-frame billboard orient (avoid allocating each frame).
const _camQuat = new THREE.Quaternion();
const _parentQuat = new THREE.Quaternion();

// A centred rounded-rectangle Shape, w×h with corner radius r — the profile the plaque is extruded from.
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

/* A text label that lives IN the 3D scene with real volume: the text sits on a chunky, beveled rounded
   plaque (a "bubble") that catches scene light on its rounded rim, so it reads as a 3D object, not a
   flat sticker. Occluded by walls. By default it's a fixed sign on a wall — it foreshortens with
   perspective as you move, and reads (never mirrored) from either side. Pass `{ billboard: true }` and
   call faceCamera(camera) each frame to make it track the camera instead (e.g. an enemy health bar).
   Draw whatever you want on `ctx` (a px[0]×px[1] canvas), then call flush(); the text panel is `size`
   world units and the plaque is sized to frame it. Add `mesh` under the owner's group and position it. */
export class WorldLabel {
  readonly mesh: THREE.Group;
  readonly ctx: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;
  private billboard: boolean;
  private tex: THREE.CanvasTexture;
  private geometry: THREE.PlaneGeometry;
  private material: THREE.MeshBasicMaterial;
  private plaqueGeo: THREE.ExtrudeGeometry;
  private plaqueMat: THREE.MeshStandardMaterial;

  constructor(px: [number, number], size: [number, number], opts: WorldLabelOptions = {}) {
    [this.w, this.h] = px;
    this.billboard = opts.billboard ?? false;
    const [sw, sh] = size;
    const canvas = document.createElement('canvas');
    canvas.width = this.w;
    canvas.height = this.h;
    this.ctx = canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(canvas);
    this.tex.anisotropy = 4; // crisper at grazing angles
    // Unlit so scene lighting can't wash out the text. alphaTest (not blending) so the panel renders
    // in the OPAQUE pass: it writes depth and is drawn deterministically — occluded by walls in front,
    // but never winking on/off from transparency sort order. Single-sided (FrontSide) so text never
    // mirrors; the canvas' clear pixels (rounded corners) are cut out by the alpha test.
    this.material = new THREE.MeshBasicMaterial({ map: this.tex, alphaTest: 0.5 });
    this.geometry = new THREE.PlaneGeometry(sw, sh);
    this.mesh = new THREE.Group();

    // The volume: a rounded plaque, a bit larger than the text, extruded with a big soft bevel so its
    // rim bulges like a bubble and catches light (lit MeshStandardMaterial, faint emissive so it never
    // goes fully black). This is what gives the label depth.
    const pad = sh * 0.32;
    const shape = roundedRectShape(sw + pad, sh + pad, (sh + pad) * 0.48);
    const bevel = sh * 0.16;
    this.plaqueGeo = new THREE.ExtrudeGeometry(shape, {
      depth: sh * 0.3, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4,
      curveSegments: 12,
    });
    this.plaqueGeo.center();
    this.plaqueGeo.computeBoundingBox();
    const frontZ = this.plaqueGeo.boundingBox!.max.z;
    const bg = opts.background ?? 0x16161f;
    this.plaqueMat = new THREE.MeshStandardMaterial({
      color: bg,
      roughness: 0.3,
      metalness: 0.15,
      emissive: bg,
      emissiveIntensity: 0.35,
    });
    this.mesh.add(new THREE.Mesh(this.plaqueGeo, this.plaqueMat));

    // The text panel(s), sitting just proud of the plaque's front face. A billboard only ever shows its
    // front (it's re-aimed at the camera), so one suffices; a fixed sign gets a back panel too so it
    // reads from behind.
    const front = new THREE.Mesh(this.geometry, this.material);
    front.position.z = frontZ + 0.004;
    this.mesh.add(front);
    if (!this.billboard) {
      const back = new THREE.Mesh(this.geometry, this.material);
      back.rotation.y = Math.PI;
      back.position.z = -(frontZ + 0.004);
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
    this.plaqueGeo.dispose();
    this.plaqueMat.dispose();
  }
}
