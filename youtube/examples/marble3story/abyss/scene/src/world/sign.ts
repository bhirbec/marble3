// The brand, carved in the world: Marble3's pixel marble and two lines of pixel type, as cells to
// set into the gate's face. The marble is the site's logo (website/public/logo.svg) cell for cell.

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

/** A lit cell: column and row from the sign's top-left corner, which line it belongs to, and how bright. */
export type SignCell = { col: number; row: number; line: 'marble' | 'name' | 'tag'; tone: number };

const width = (text: string) => [...text].reduce((w, ch) => w + GLYPHS[ch][0].length + 1, -1);

/** The marble, `MARBLE3.DEV` under it and `3D GAME ENGINE` under that, centred on each other. */
export const signCells = () => {
  const cells: SignCell[] = [];
  const [name, tag] = ['MARBLE3.DEV', '3D GAME ENGINE'];
  const cols = Math.max(width(name), width(tag));
  const type = (text: string, row: number, line: SignCell['line']) => {
    let col = Math.floor((cols - width(text)) / 2);
    for (const ch of text) {
      const g = GLYPHS[ch];
      g.forEach((bits, r) => [...bits].forEach((b, c) => b === '1' && cells.push({ col: col + c, row: row + r, line, tone: 1 })));
      col += g[0].length + 1;
    }
  };
  const logo = Math.floor((cols - 8) / 2);
  MARBLE.forEach((bits, r) => [...bits].forEach((b, c) => b !== '0' && cells.push({ col: logo + c, row: r, line: 'marble', tone: b === '2' ? 1.5 : b === '3' ? 0.45 : 1 })));
  type(name, 10, 'name');
  type(tag, 19, 'tag');
  return { cells, cols, rows: 26 };
};
