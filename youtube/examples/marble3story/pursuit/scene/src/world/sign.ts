// The brand, built into the world: an old beacon gantry spanning the canyon's mouth with Marble3's
// marble, `MARBLE3.DEV` and `3D GAME ENGINE` in lit pixel type, facing whatever comes down the canyon.
import * as THREE from 'three';

import { MARBLE } from './ships';
import { CYAN, PINK, type Voxel } from './voxels';

const GLYPHS: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  I: ['111', '010', '010', '010', '010', '010', '111'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '.': ['0', '0', '0', '0', '0', '0', '1'],
  ' ': ['00', '00', '00', '00', '00', '00', '00'],
};
const width = (text: string) => [...text].reduce((w, ch) => w + GLYPHS[ch][0].length + 1, -1);

const PANEL = new THREE.Color(0.08, 0.085, 0.1);
const STEEL = new THREE.Color(0.2, 0.2, 0.22);
const RIM = new THREE.Color(0.32, 0.3, 0.3);

/**
 * The gantry's voxels around `centre` (the middle of the board's bottom edge), its face towards
 * `-forward`, legs standing `span` apart down to `foot`. Cells are `cell` metres.
 */
export function gantry(centre: THREE.Vector3, forward: THREE.Vector3, span: number, foot: number, cell = 0.8) {
  // Seen from the front, looking along `forward`, the reader's right is forward x up.
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const lit = new Map<string, { colour: THREE.Color; glow: number }>();
  const [name, tag] = ['MARBLE3.DEV', '3D GAME ENGINE'];
  const inner = Math.max(width(name), width(tag)) + 12;
  const put = (text: string, col: number, row: number, colour: THREE.Color, glow: number) => {
    for (const ch of text) {
      const g = GLYPHS[ch];
      g.forEach((bits, r) => [...bits].forEach((b, c) => b === '1' && lit.set(`${col + c},${row + r}`, { colour, glow })));
      col += g[0].length + 1;
    }
  };
  // The marble to the left of the two lines.
  MARBLE.forEach((bits, r) =>
    [...bits].forEach((b, c) => {
      if (b === '0') return;
      lit.set(`${c},${r + 4}`, { colour: PINK.clone().multiplyScalar(b === '2' ? 1.5 : b === '3' ? 0.45 : 1), glow: 1.1 });
    }),
  );
  put(name, 11, 0, PINK, 1.6);
  put(tag, 11 + Math.floor((width(name) - width(tag)) / 2), 9, CYAN, 1.3);
  const margin = 2;
  const cols = inner + 2 * margin - 1;
  const rows = 16 + 2 * margin;
  const voxels: Voxel[] = [];
  const at = (col: number, row: number, depth: number) =>
    centre
      .clone()
      .addScaledVector(right, (col - cols / 2 + 0.5) * cell)
      .addScaledVector(up, (rows - row - 0.5) * cell)
      .addScaledVector(forward, depth * cell);
  for (let col = 0; col < cols; col++) {
    for (let row = 0; row < rows; row++) {
      const rim = col === 0 || row === 0 || col === cols - 1 || row === rows - 1;
      const key = `${col - margin},${row - margin}`;
      const on = lit.get(key);
      const p = at(col, row, 0);
      voxels.push({ x: p.x, y: p.y, z: p.z, size: cell, color: rim ? RIM : PANEL, glow: 0 });
      if (on) {
        // Proud of the board by half a cell, so the type has an edge the low sun can catch.
        const q = at(col, row, -0.55);
        voxels.push({ x: q.x, y: q.y, z: q.z, size: cell * 0.96, color: on.colour.clone(), glow: on.glow });
      }
      const b = at(col, row, 1);
      voxels.push({ x: b.x, y: b.y, z: b.z, size: cell, color: STEEL, glow: 0 });
    }
  }
  // Two legs, a lamp on each.
  const legCell = 1.2;
  for (const side of [-1, 1]) {
    const base = centre.clone().addScaledVector(right, (side * span) / 2);
    for (let y = foot; y < centre.y + rows * cell; y += legCell) {
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const p = base.clone().addScaledVector(right, (a - 0.5) * legCell).addScaledVector(forward, (b - 0.5) * legCell).setY(y + legCell / 2);
        voxels.push({ x: p.x, y: p.y, z: p.z, size: legCell, color: STEEL, glow: 0 });
      }
    }
    const lamp = base.clone().setY(centre.y + rows * cell + 0.6);
    voxels.push({ x: lamp.x, y: lamp.y, z: lamp.z, size: 1.0, color: CYAN.clone(), glow: 3 });
  }
  // The beam the board hangs from, across the whole span.
  for (let d = -span / 2; d <= span / 2; d += legCell) {
    const p = centre.clone().addScaledVector(right, d).setY(centre.y + rows * cell + legCell / 2);
    voxels.push({ x: p.x, y: p.y, z: p.z, size: legCell, color: STEEL, glow: 0 });
  }
  return { voxels, height: rows * cell, width: cols * cell };
}
