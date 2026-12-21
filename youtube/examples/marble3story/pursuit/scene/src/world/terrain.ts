// The ground: smooth wind-built dunes as one lit mesh, and the canyon's rock as voxels on a 1.5 m
// grid. Sand is soft and continuous so it stays legible at speed; everything solid is blocks.
import * as THREE from 'three';

import { floorAt, roofAt, route, S, widthAt } from '../story/course';
import { clamp, hash3, smooth } from './math';

const sin = Math.sin;
const REACH = 70;

/** The nearest place on the canyon's line: arc length and signed distance (left positive). */
export const canyonAt = (x: number, z: number) => route.nearest(x, z, S.canyon0 - 12, S.canyon1 + 12, REACH);

/** Height of the dune field before the canyon flattens it: broad swells and crests with steep lee faces. */
const swells = (x: number, z: number) => {
  const wx = x + 18 * sin(z * 0.011 + 0.7) + 9 * sin(x * 0.007 + z * 0.004);
  const wz = z + 14 * sin(x * 0.009 + 2.1);
  return 4.2 * sin(wx * 0.019 + 0.6 * sin(wz * 0.013)) + 2.4 * sin(wz * 0.017 + wx * 0.006);
};
const crestAmp = (x: number, z: number) => 3.0 * (0.62 + 0.38 * sin(z * 0.019 + x * 0.004));
const crest = (x: number, z: number) => {
  const wx = x + 18 * sin(z * 0.011 + 0.7);
  const u = wx * 0.072 + 1.1 * sin(z * 0.024) + 0.5 * sin(z * 0.061 + x * 0.01);
  const f = u - Math.floor(u);
  // Windward rise over 70% of the wavelength, a lee face over the rest.
  const p = f < 0.7 ? (f / 0.7) ** 1.6 : 1 - smooth((f - 0.7) / 0.3);
  return p * crestAmp(x, z);
};

/** How much of the dune field survives near the canyon: none at the rim, all of it 80 m out. */
const duneMask = (c: { s: number; d: number } | null) => {
  if (!c) return 1;
  return smooth((Math.abs(c.d) - widthAt(c.s) / 2 - 8) / 75);
};

/** The sand's height at (x, z): the dunes, or the canyon's floor inside its walls. */
export const sandAt = (x: number, z: number, c = canyonAt(x, z)) => {
  if (c && Math.abs(c.d) < widthAt(c.s) / 2 + 3) {
    return floorAt(c.s) + 0.35 * sin(x * 0.21 + z * 0.05) * sin(z * 0.17);
  }
  return (swells(x, z) + crest(x, z)) * duneMask(c);
};

/** The surface the skiff holds its height above: the dunes without their crests, or the canyon floor. */
export const flightFloor = (x: number, z: number) => {
  const c = canyonAt(x, z);
  if (c && Math.abs(c.d) < widthAt(c.s) / 2 + 3) return floorAt(c.s);
  return (swells(x, z) + 0.55 * crestAmp(x, z)) * duneMask(c);
};

const TMP = new THREE.Color();

/** Sand colour: pale crests, warmer hollows. */
const sandColour = (y: number, x: number, z: number, out: THREE.Color) => {
  const v = clamp((y + 6) / 16);
  const n = 0.04 * sin(x * 0.05 + z * 0.031) + 0.03 * sin(z * 0.08);
  out.setRGB(0.74 + 0.16 * v + n, 0.46 + 0.14 * v + n * 0.8, 0.27 + 0.1 * v + n * 0.5);
  // The canyon's floor: redder sand washed down from the walls.
  return out.lerp(TMP.setRGB(0.66, 0.38, 0.23), smooth((-y - 6) / 22));
};

/** A grid mesh of the sand from (x0, z0) to (x1, z1) at `cell` metres; cells for which `skip` is true are left out. */
export function sandMesh(x0: number, z0: number, x1: number, z1: number, cell: number, material: THREE.Material, lift = 0, skip?: (x: number, z: number) => boolean) {
  const nx = Math.ceil((x1 - x0) / cell);
  const nz = Math.ceil((z1 - z0) / cell);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  const col = new Float32Array((nx + 1) * (nz + 1) * 3);
  const c = new THREE.Color();
  const far = cell > 20;
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = x0 + i * cell;
      const z = z0 + j * cell;
      // Far away the crests would alias into stripes: only the swells reach the horizon.
      const y = far ? swells(x, z) + 1.4 : sandAt(x, z);
      const k = (j * (nx + 1) + i) * 3;
      pos[k] = x;
      pos[k + 1] = y + lift;
      pos[k + 2] = z;
      sandColour(y, x, z, c);
      col[k] = c.r;
      col[k + 1] = c.g;
      col[k + 2] = c.b;
    }
  }
  const index: number[] = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      if (skip?.(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell)) continue;
      const a = j * (nx + 1) + i;
      const b = a + 1;
      const d = a + nx + 1;
      const e = d + 1;
      index.push(a, d, b, b, d, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  mesh.castShadow = !far;
  return mesh;
}

/**
 * The sand's material: vertex colours, and wind ripples drawn into its normal in world space, faded
 * out with distance before they can shimmer.
 */
export function sandMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSandWorld;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSandWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSandWorld;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec2 p = vSandWorld.xz;
          float k = p.x * 1.9 + 1.3 * sin(p.y * 0.23) + 0.6 * sin(p.y * 0.71 + p.x * 0.13);
          // Fade the ripples where a pixel spans more than a few of them.
          float fade = 1.0 - smoothstep(0.25, 0.9, length(fwidth(p)) * 1.9);
          float slope = cos(k) * 0.22 * fade;
          vec3 bump = vec3(slope, 0.0, 0.0);
          normal = normalize(normal - (viewMatrix * vec4(bump, 0.0)).xyz);
        }`,
      );
  };
  return m;
}

// ---- Rock

export const G = 1.5;
/** A rock voxel: centre, edge length, colour. */
export type Block = { x: number; y: number; z: number; size: number; r: number; g: number; b: number; glow?: number };

type Column = { s: number; d: number; w: number; floor: number; roof: number; top: number; sand: number } | null;

// Sandstone, kept close in hue so the strata read as one rock rather than stripes of paint.
const STRATA = [0xb46e48, 0xbd7850, 0xca8c62, 0xab6644, 0xd49e74, 0xa86242, 0xc4845a].map((h) => new THREE.Color(h));

/** Where a wall's face is, past half the width: ledges and strata, gentler where the canyon is narrow. */
export const ledge = (s: number, y: number, side: number, w: number) => {
  const shelf = Math.floor((y + 44 + 2 * sin(s * 0.013)) / 6.5) % 2 ? 1.3 : -0.5;
  const n = 1.8 * sin(y * 0.31 + s * 0.021 + side * 2) + 1.4 * sin(s * 0.066 + side * 3.1) + 0.9 * sin(s * 0.17 + y * 0.12) + shelf;
  return n * clamp((w - 8) / 22, 0.12, 1);
};

/** The window: a fin of rock across the canyon at its mark, with a hole the skiff rolls through. */
export type Window = { s: number; hole: THREE.Vector2; radius: number };

export class Rock {
  readonly blocks: Block[] = [];
  private columns = new Map<string, Column>();

  constructor(private windowFin: Window) {
    const seen = new Set<string>();
    for (let s = S.canyon0 - 14; s <= S.canyon1 + 14; s += 1) {
      const p = route.at(s, new THREE.Vector3());
      const r = Math.ceil((widthAt(s) / 2 + 9) / G);
      const gx = Math.floor(p.x / G);
      const gz = Math.floor(p.z / G);
      for (let i = -r; i <= r; i++) for (let k = -r; k <= r; k++) seen.add(`${gx + i},${gz + k}`);
    }
    for (const key of seen) {
      const [gx, gz] = key.split(',').map(Number);
      const col = this.column(gx, gz);
      if (!col) continue;
      const lo = Math.floor((col.floor - 3) / G);
      const hi = Math.ceil((col.top + 0.5) / G);
      for (let gy = lo; gy <= hi; gy++) {
        if (!this.solid(gx, gy, gz)) continue;
        const exposed = [
          [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
        ].some(([a, b, c]) => this.air(gx + a, gy + b, gz + c));
        if (!exposed) continue;
        const y = (gy + 0.5) * G;
        const band = STRATA[Math.floor((y + 60 + 3.5 * sin(col.s * 0.017) + 1.2 * sin(gx * 0.7 + gz * 0.4)) / 4.4) % STRATA.length];
        const shade = (0.62 + 0.38 * clamp((y - col.floor) / 16)) * (0.94 + 0.12 * hash3(gx, gy, gz)) * (col.roof < 900 && y < col.top - 1 ? 0.72 : 1);
        this.blocks.push({ x: (gx + 0.5) * G, y, z: (gz + 0.5) * G, size: G, r: band.r * shade, g: band.g * shade, b: band.b * shade });
      }
    }
  }

  private column(gx: number, gz: number): Column {
    const key = `${gx},${gz}`;
    if (this.columns.has(key)) return this.columns.get(key)!;
    const x = (gx + 0.5) * G;
    const z = (gz + 0.5) * G;
    const c = canyonAt(x, z);
    let col: Column = null;
    if (c) {
      const w = widthAt(c.s);
      const floor = floorAt(c.s);
      const roof = roofAt(c.s);
      // Crags along the rim, here and there a few metres proud of the plateau.
      const crag = Math.max(0, sin(c.s * 0.043 + (c.d > 0 ? 1.7 : 4.1)) * sin(c.s * 0.011 + 0.4)) * 4.5;
      col = { s: c.s, d: c.d, w, floor, roof: floor + roof, top: -floor < 2 ? floor + 0.4 : crag + 0.6, sand: sandAt(x, z, c) };
    }
    this.columns.set(key, col);
    return col;
  }

  private solid(gx: number, gy: number, gz: number) {
    const col = this.column(gx, gz);
    if (!col) return false;
    const y = (gy + 0.5) * G;
    const ad = Math.abs(col.d);
    const side = col.d > 0 ? 1 : -1;
    if (y > col.top || y < col.floor - 3) return false;
    if (ad > col.w / 2 + 8.5) return false;
    // The canyon's start: rock only where it is deep enough to have walls.
    if (-col.floor < 1.5) return false;
    if (ad >= col.w / 2 + ledge(col.s, y, side, col.w)) return true;
    if (y >= col.roof) return true;
    const fin = this.windowFin;
    if (Math.abs(col.s - fin.s) < 1.6) {
      const dy = y - fin.hole.y;
      const dx = col.d - fin.hole.x;
      // An oval a little wider than tall.
      return (dx / 1.2) ** 2 + dy ** 2 > fin.radius ** 2;
    }
    return false;
  }

  private air(gx: number, gy: number, gz: number) {
    if (this.solid(gx, gy, gz)) return false;
    const x = (gx + 0.5) * G;
    const z = (gz + 0.5) * G;
    const col = this.column(gx, gz);
    const sand = col ? col.sand : sandAt(x, z);
    return (gy + 0.5) * G > sand - 0.4;
  }
}
