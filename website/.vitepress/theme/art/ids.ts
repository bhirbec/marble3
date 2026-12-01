/* The site's style is Arcade. The four other art directions stay in the code, and `?art=<id>`
   shows one for that visit (the head script in config.ts reads this list), but nothing on the
   page offers the choice and none is remembered. */

export const ARTS = [
  { id: 'prism', label: 'Prism' },
  { id: 'wireframe', label: 'Wireframe' },
  { id: 'riso', label: 'Riso' },
  { id: 'flat', label: 'Flat' },
  { id: 'arcade', label: 'Arcade' },
] as const;

export type ArtId = (typeof ARTS)[number]['id'];

export const DEFAULT_ART: ArtId = 'arcade';
