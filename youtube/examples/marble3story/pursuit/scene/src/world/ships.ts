// The two ships, as voxels of several sizes: shapes sampled on a grid, only their skins kept. Local
// axes: +z the nose, +y up, +x the left wing.
import * as THREE from 'three';

import { clamp, hash3, smooth } from './math';
import { CYAN, PINK, type Voxel, voxelMaterial, voxelMesh } from './voxels';

const col = (r: number, g: number, b: number) => new THREE.Color(r, g, b);

/** Samples `inside` on a grid of `size` over a box, keeping cells with an empty neighbour. */
function skin(size: number, lo: [number, number, number], hi: [number, number, number], inside: (x: number, y: number, z: number) => boolean, paint: (x: number, y: number, z: number) => [THREE.Color, number]) {
  const out: Voxel[] = [];
  const n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / size));
  const at = (i: number, j: number, k: number) => inside(lo[0] + (i + 0.5) * size, lo[1] + (j + 0.5) * size, lo[2] + (k + 0.5) * size);
  for (let i = 0; i < n[0]; i++) {
    for (let j = 0; j < n[1]; j++) {
      for (let k = 0; k < n[2]; k++) {
        if (!at(i, j, k)) continue;
        if (at(i + 1, j, k) && at(i - 1, j, k) && at(i, j + 1, k) && at(i, j - 1, k) && at(i, j, k + 1) && at(i, j, k - 1)) continue;
        const x = lo[0] + (i + 0.5) * size;
        const y = lo[1] + (j + 0.5) * size;
        const z = lo[2] + (k + 0.5) * size;
        const [c, glow] = paint(x, y, z);
        out.push({ x, y, z, size, color: c, glow });
      }
    }
  }
  return out;
}

// A 5-row pixel face for small markings, 3 wide but for M and V.
const SMALL: Record<string, string[]> = {
  M: ['10001', '11011', '10101', '10001', '10001'],
  A: ['010', '101', '111', '101', '101'],
  R: ['110', '101', '110', '101', '101'],
  B: ['110', '101', '110', '101', '110'],
  L: ['100', '100', '100', '100', '111'],
  E: ['111', '100', '110', '100', '111'],
  '3': ['111', '001', '011', '001', '111'],
  '.': ['0', '0', '0', '0', '1'],
  D: ['110', '101', '101', '101', '110'],
  V: ['10001', '10001', '10001', '01010', '00100'],
};

/** Marble3's pixel marble (website/public/logo.svg), 8 x 8: 1 body, 2 highlight, 3 shade. */
export const MARBLE = ['00111100', '01221110', '12211113', '12111113', '11111133', '11111133', '01111330', '00133300'];

const WHITE = col(0.9, 0.9, 0.88);
const PANEL = col(0.78, 0.79, 0.8);
const UNDER = col(0.32, 0.33, 0.36);
const GLASS = col(0.03, 0.1, 0.13);
const METAL = col(0.28, 0.29, 0.32);
const NAVY = col(0.07, 0.08, 0.14);

/** The skiff: 3.2 m long, a white dart with twin engines, pink leading edges and its name on both flanks. */
export function skiffVoxels(): Voxel[] {
  const V = 0.08;
  const wf = (z: number) => (z > 0.55 ? 0.28 * Math.max(0, 1 - ((z - 0.55) / 1.08) ** 1.25) : z < -1.05 ? 0.28 - 0.1 * clamp((-1.05 - z) / 0.45) : 0.28);
  const hf = (z: number) => (z > 0.55 ? 0.19 * Math.max(0.15, 1 - ((z - 0.55) / 1.08) ** 1.6) : 0.19);
  const fuselage = (x: number, y: number, z: number) => z > -1.5 && z < 1.63 && (x / Math.max(1e-3, wf(z))) ** 2 + (y / hf(z)) ** 2 <= 1;
  const canopy = (x: number, y: number, z: number) => y > 0.08 && (x / 0.17) ** 2 + ((y - 0.13) / 0.15) ** 2 + ((z - 0.48) / 0.46) ** 2 <= 1;
  const leading = (ax: number) => 0.32 - ((ax - 0.25) / 1.12) * 1.36;
  const wing = (x: number, y: number, z: number) => {
    const ax = Math.abs(x);
    return ax > 0.2 && ax < 1.36 && z <= leading(ax) && z >= -1.32 + 0.06 * ax && Math.abs(y + 0.03 + 0.05 * ax) < 0.045;
  };
  const fin = (x: number, y: number, z: number) => {
    const ax = Math.abs(x);
    const tilt = ax - 1.26 - 0.25 * y;
    return Math.abs(tilt) < 0.05 && y > -0.05 && y < 0.3 && z > -1.32 && z < -1.0 + 0.4 * (0.3 - y) * 0.6;
  };
  const engine = (x: number, y: number, z: number) => {
    const ex = Math.abs(x) - 0.42;
    return z > -1.52 && z < -0.25 && ex * ex + (y + 0.02) ** 2 <= 0.13 ** 2 * (z > -0.45 ? clamp((-0.25 - z) / 0.2) : 1);
  };
  const inside = (x: number, y: number, z: number) => fuselage(x, y, z) || canopy(x, y, z) || wing(x, y, z) || fin(x, y, z) || engine(x, y, z);
  const voxels = skin(V, [-1.45, -0.3, -1.6], [1.45, 0.42, 1.7], inside, (x, y, z) => {
    const ax = Math.abs(x);
    if (engine(x, y, z) && !fuselage(x, y, z) && !wing(x, y, z)) return z < -1.42 ? [CYAN.clone(), 3.2] : [METAL, 0];
    if (canopy(x, y, z) && !fuselage(x, y, z)) return Math.abs(z - 0.48) > 0.38 || ax > 0.13 ? [CYAN.clone().multiplyScalar(0.7), 0.6] : [GLASS, 0.05];
    if (fin(x, y, z)) return y > 0.2 ? [CYAN.clone(), 1.5] : [WHITE, 0];
    if (wing(x, y, z) && !fuselage(x, y, z)) {
      if (y < -0.06 - 0.05 * ax) return [UNDER, 0];
      if (leading(ax) - z < 0.13) return [PINK.clone(), 0.35];
      if (ax > 1.24) return [CYAN.clone(), 0.8];
      return [(Math.floor(ax / 0.32) + Math.floor(z / 0.4)) % 2 ? WHITE : PANEL, 0];
    }
    if (y < -0.1) return [UNDER, 0];
    // A pink spine from the canopy to the tail.
    if (ax < 0.05 && y > 0.1 && z < 0.05) return [PINK.clone(), 0.25];
    return [z > 1.3 ? PANEL : WHITE, 0];
  });
  // The name on each flank, readable from that side: pink on a dark band, 3 cm pixels.
  const P = 0.03;
  const text = 'MARBLE3.DEV';
  const glyphs = [...text].map((ch) => SMALL[ch]);
  const width = glyphs.reduce((w, g) => w + g[0].length + 1, -1);
  // Raised clear of the wing root and the engine, which hid the lower rows from a level camera.
  const LIFT = 0.15;
  for (const side of [1, -1]) {
    const x = side * 0.315;
    // From the left flank the text runs nose to tail; from the right, tail to nose.
    const z0 = side > 0 ? 0.44 : 0.44 - width * P;
    const dir = side > 0 ? -1 : 1;
    for (let c = -1; c <= width; c++) {
      for (let r = -1; r <= 5; r++) {
        const zc = z0 + dir * (c + 0.5) * P;
        voxels.push({ x, y: (2 - r) * P + LIFT, z: zc, size: P, color: NAVY, glow: 0 });
      }
    }
    let at = 0;
    for (const g of glyphs) {
      g.forEach((bits, r) =>
        [...bits].forEach((bit, cc) => {
          if (bit !== '1') return;
          const c = at + cc;
          const zc = z0 + dir * (c + 0.5) * P;
          voxels.push({ x: x + side * 0.012, y: (2 - r) * P + LIFT, z: zc, size: P * 1.02, color: PINK.clone(), glow: 0.9 });
        }),
      );
      at += g[0].length + 1;
    }
  }
  // The marble on top of each wing.
  const L = 0.055;
  for (const side of [1, -1]) {
    MARBLE.forEach((bits, r) =>
      [...bits].forEach((bit, c) => {
        if (bit === '0') return;
        const tone = bit === '2' ? 1.35 : bit === '3' ? 0.5 : 1;
        const ax = 0.62 + (side > 0 ? 7 - c : c) * L;
        voxels.push({ x: side * ax, y: -0.03 - 0.05 * ax + 0.045, z: -0.62 + (3.5 - r) * L, size: L, color: PINK.clone().multiplyScalar(tone), glow: 0.4 });
      }),
    );
  }
  return voxels;
}

const HULL = [col(0.14, 0.15, 0.17), col(0.18, 0.19, 0.21), col(0.12, 0.12, 0.14), col(0.21, 0.21, 0.23)];
const RUST = col(0.42, 0.11, 0.06);
const EMBER = new THREE.Color(1.0, 0.36, 0.1);

/** The hunter: a 42 m gunship, dark and broad, with two forward booms that carry its guns. */
export function hunterVoxels(): { hull: Voxel[]; guns: Voxel[] } {
  const V = 0.5;
  const wb = (z: number) => 3.0 + 3.0 * smooth((10 - z) / 26);
  const core = (x: number, y: number, z: number) => {
    if (z < -19 || z > 13) return false;
    const w = wb(z) * (z > 9 ? 1 - (z - 9) / 5 : 1);
    if (Math.abs(x) > w) return false;
    const h = 2.4 * (1 - 0.6 * (x / w) ** 2) * (z > 9 ? 1 - (z - 9) / 6 : 1);
    return y > -h && y < h * 0.85;
  };
  const wing = (x: number, y: number, z: number) => {
    const ax = Math.abs(x);
    if (ax < 4 || ax > 17.5) return false;
    const le = 4 - (ax - 4) * 0.95;
    const te = -17 + (ax - 4) * 0.28;
    return z < le && z > te && Math.abs(y + 0.15 * (ax - 4) * 0.1) < 0.75 - 0.03 * ax;
  };
  const boom = (x: number, y: number, z: number) => {
    const bx = Math.abs(x) - 4.6;
    return z > 6 && z < 21 && bx * bx * 0.6 + y * y < 1.25 * (z > 18 ? 1 - (z - 18) / 5 : 1);
  };
  const spine = (x: number, y: number, z: number) => z > -15 && z < 8.5 && Math.abs(x) < 1.4 - 0.25 * Math.max(0, y - 2) && y > 0 && y < 3.6 - 0.08 * Math.max(0, z);
  const fin = (x: number, y: number, z: number) => Math.abs(Math.abs(x) - 6.5 - 0.3 * y) < 0.4 && y > 0 && y < 4.2 && z > -18 && z < -12 + (4.2 - y) * 0.9;
  const inside = (x: number, y: number, z: number) => core(x, y, z) || wing(x, y, z) || boom(x, y, z) || spine(x, y, z) || fin(x, y, z);
  const hull = skin(V, [-18, -3, -20], [18, 4.5, 21.5], inside, (x, y, z) => {
    const ax = Math.abs(x);
    // The bridge's slit, its one eye.
    if (spine(x, y, z) && z > 6.4 && y > 2.0 && y < 3.1) return [EMBER.clone(), 2.4];
    if (z < -18.4 && core(x, y, z) && (Math.abs(ax - 2) < 0.9 || Math.abs(ax - 4.6) < 0.8) && y < 1.4 && y > -1.6) return [EMBER.clone(), 3.0];
    if (wing(x, y, z) && ax > 16.4) return [EMBER.clone(), 1.6];
    if (wing(x, y, z) && Math.abs(ax - 11) < 0.9 && y > 0) return [RUST, 0];
    if (y < -1.2) return [HULL[2], 0];
    const k = Math.floor(hash3(Math.floor(x / 2), Math.floor(y / 2), Math.floor(z / 3)) * 4);
    return [HULL[k], 0];
  });
  // Armour plates on the wings and booms, a size up.
  const plates: Voxel[] = [];
  for (let x = -15; x <= 15; x += 1) {
    for (let z = -15; z <= 18; z += 1) {
      const h = hash3(x, 7, z);
      if (h < 0.78) continue;
      const ax = Math.abs(x);
      let y = NaN;
      if (wing(x, 0.6, z) && ax > 5) y = 0.95 - 0.03 * ax;
      else if (boom(x, 0, z)) y = 1.25;
      if (!Number.isNaN(y)) plates.push({ x, y, z, size: 1, color: h > 0.93 ? RUST : HULL[Math.floor(h * 40) % 4], glow: 0 });
    }
  }
  // The guns at the booms' tips: small and hot.
  const guns: Voxel[] = [];
  for (const side of [1, -1]) {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 3; k++) {
      if ((i === 0 || i === 3) && (j === 0 || j === 3)) continue;
      guns.push({ x: side * 4.6 + (i - 1.5) * 0.25, y: -0.1 + (j - 1.5) * 0.25, z: 20.6 + k * 0.25, size: 0.25, color: EMBER.clone(), glow: 1 });
    }
  }
  return { hull: [...hull, ...plates], guns };
}

/** A ship as a group: its voxels, one draw each for skin and lights. */
export function shipGroup(voxels: Voxel[], edge: number, roughness: number, metalness: number) {
  const group = new THREE.Group();
  const material = voxelMaterial({ roughness, metalness, envMapIntensity: 0.9 }, edge);
  group.add(voxelMesh(voxels, material, true));
  return group;
}

