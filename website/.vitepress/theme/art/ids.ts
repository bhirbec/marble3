/* The six art directions, as plain data: the picker, the logos and the head script in config.ts
   (which sets <html data-art> before first paint) all read this list. */

export const ARTS = [
  { id: 'atelier', label: 'Atelier' },
  { id: 'prism', label: 'Prism' },
  { id: 'wireframe', label: 'Wireframe' },
  { id: 'riso', label: 'Riso' },
  { id: 'flat', label: 'Flat' },
  { id: 'arcade', label: 'Arcade' },
] as const;

export type ArtId = (typeof ARTS)[number]['id'];

export const DEFAULT_ART: ArtId = 'prism';
export const STORAGE_KEY = 'marble3-art';
