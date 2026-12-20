// The brand, built in the world: Marble3's pixel marble and two lines of pixel type, as cells for
// the swarm to fill with lit voxels. The marble is the site's logo (website/public/logo.svg) cell for cell.
import { CYAN_TRIM, HULL, JOINT, PINK_TRIM } from './robot';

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

// The logo's 8 x 8 cells: 1 the marble, 2 its highlight, 3 its shaded edge.
const MARBLE = ['00111100', '01221110', '12211113', '12111113', '11111133', '11111133', '01111330', '00133300'];

/** A lit cell of the sign: column and row from its top-left corner, and what it is made of. */
export type SignCell = { col: number; row: number; mat: number; tone: number; back?: boolean };

const line = (text: string, col: number, row: number, mat: number, out: SignCell[]) => {
  for (const ch of text) {
    const g = GLYPHS[ch];
    g.forEach((bits, r) => [...bits].forEach((b, c) => b === '1' && out.push({ col: col + c, row: row + r, mat, tone: 1 })));
    col += g[0].length + 1;
  }
  return col - 1;
};
const width = (text: string) => [...text].reduce((w, ch) => w + GLYPHS[ch][0].length + 1, -1);

const MARGIN = 2;
const POSTS = 14;

/**
 * A dark board on two posts: the marble, `MARBLE3.DEV` under it, `3D GAME ENGINE` under that, centred
 * on each other. Rows past `rows` are the posts, going down into the ground.
 */
export const signCells = () => {
  const lit: SignCell[] = [];
  const [name, tag] = ['MARBLE3.DEV', '3D GAME ENGINE'];
  const inner = Math.max(width(name), width(tag));
  const logo = Math.floor((inner - 8) / 2);
  MARBLE.forEach((bits, r) => [...bits].forEach((b, c) => b !== '0' && lit.push({ col: logo + c, row: r, mat: PINK_TRIM, tone: b === '2' ? 1.4 : b === '3' ? 0.45 : 1 })));
  line(name, Math.floor((inner - width(name)) / 2), 10, PINK_TRIM, lit);
  line(tag, Math.floor((inner - width(tag)) / 2), 19, CYAN_TRIM, lit);
  const [cols, rows] = [inner + 2 * MARGIN, 26 + 2 * MARGIN];
  const cells = new Map<string, SignCell>();
  for (let col = 0; col < cols; col++) {
    for (let row = 0; row < rows; row++) {
      const rim = col === 0 || row === 0 || col === cols - 1 || row === rows - 1;
      cells.set(`${col},${row}`, { col, row, mat: rim ? JOINT : HULL, tone: 0 });
    }
  }
  for (const c of lit) cells.set(`${c.col + MARGIN},${c.row + MARGIN}`, { ...c, col: c.col + MARGIN, row: c.row + MARGIN });
  // A second, unlit layer behind the board: from the back it is a dark panel, not the type mirrored.
  const back = [...cells.values()].map((c) => ({ col: c.col, row: c.row, mat: HULL, tone: 0, back: true }));
  for (const col of [14, 15, cols - 16, cols - 15]) for (let k = 0; k < POSTS; k++) cells.set(`${col},${rows + k}`, { col, row: rows + k, mat: JOINT, tone: 0 });
  return { cells: [...cells.values(), ...back], cols, rows };
};
