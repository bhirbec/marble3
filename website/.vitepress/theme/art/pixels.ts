/* Arcade's name, drawn pixel by pixel: the display face's bold M closes up into an H at this size
   ("Harble3"), so the wordmark has letters of its own. Seven rows; the 3 is classed apart for its
   own colour. */

const GLYPHS: Record<string, string[]> = {
  M: ['##...##', '###.###', '#######', '##.#.##', '##...##', '##...##', '##...##'],
  A: ['.####.', '##..##', '##..##', '######', '##..##', '##..##', '##..##'],
  R: ['#####.', '##..##', '##..##', '#####.', '##.##.', '##..##', '##..##'],
  B: ['#####.', '##..##', '##..##', '#####.', '##..##', '##..##', '#####.'],
  L: ['##....', '##....', '##....', '##....', '##....', '##....', '######'],
  E: ['######', '##....', '##....', '#####.', '##....', '##....', '######'],
  '3': ['#####.', '....##', '....##', '.####.', '....##', '....##', '#####.'],
};

let x = 0;
const letters = [...'MARBLE3'].map((letter) => {
  const rows = GLYPHS[letter];
  // One rectangle per run of lit pixels in a row.
  const d = rows.flatMap((row, y) => [...row.matchAll(/#+/g)].map((run) => `M${x + run.index!} ${y}h${run[0].length}v1h-${run[0].length}z`)).join('');
  x += rows[0].length + 1;
  return `<path${letter === '3' ? ' class="n"' : ''} d="${d}"/>`;
});

export const PIXEL_WORDMARK = `<svg class="m3-pixels" viewBox="0 0 ${x - 1} 7" shape-rendering="crispEdges" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${letters.join('')}</svg>`;
