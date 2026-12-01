import { Box3, CanvasTexture, DataTexture, MathUtils, NearestFilter, type OrthographicCamera, type PerspectiveCamera, RedFormat, SRGBColorSpace, Vector3 } from 'three';

/* What the hero scenes share: framing a camera on a box whatever the stage's shape, small
   generated textures, and a list of GPU resources to free. Three only, like the scenes' first frame. */

export type Disposable = { dispose(): void };

export class Bin {
  private items: Disposable[] = [];

  add<T extends Disposable>(item: T): T {
    this.items.push(item);
    return item;
  }

  dispose() {
    for (const item of this.items) item.dispose();
    this.items = [];
  }
}

const corner = new Vector3();

/** Sizes an orthographic camera, already aimed, so `box` fills the stage with `pad` around it. */
export const frameOrtho = (camera: OrthographicCamera, box: Box3, aspect: number, pad = 1.1) => {
  camera.updateMatrixWorld();
  const view = new Box3();
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    view.expandByPoint(corner.applyMatrix4(camera.matrixWorldInverse));
  }
  const [cx, cy] = [(view.min.x + view.max.x) / 2, (view.min.y + view.max.y) / 2];
  const half = Math.max((view.max.y - view.min.y) / 2, (view.max.x - view.min.x) / 2 / aspect) * pad;
  camera.left = cx - half * aspect;
  camera.right = cx + half * aspect;
  camera.top = cy + half;
  camera.bottom = cy - half;
  camera.updateProjectionMatrix();
};

/** The distance from which a sphere of `radius` fits a perspective camera's frame, tall or wide. */
export const fitDistance = (camera: PerspectiveCamera, radius: number, aspect: number) => {
  const v = MathUtils.degToRad(camera.fov) / 2;
  const h = Math.atan(Math.tan(v) * aspect);
  return radius / Math.sin(Math.min(v, h));
};

/** Two flat tones for MeshToonMaterial: lit or not, nothing between. */
export const twoTone = () => {
  const ramp = new DataTexture(new Uint8Array([0, 255]), 2, 1, RedFormat);
  ramp.minFilter = ramp.magFilter = NearestFilter;
  ramp.needsUpdate = true;
  return ramp;
};

/** A texture painted on a 2D canvas of `size` px. */
export const painted = (size: number, paint: (c: CanvasRenderingContext2D, size: number) => void) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  paint(canvas.getContext('2d')!, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
};

/** Seeded, so a scene composes the same way on every visit. */
export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
