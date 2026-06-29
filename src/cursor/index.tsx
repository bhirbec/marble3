// Cursors come in two flavours:
//   - sprite reticles (BaseCursor → Crosshair/Ring, + LaserPointer) for shooter-style
//     aiming, used by /quickfps;
//   - the DOM LookAtCursor, the canonical interaction cursor (focus + click-to-interact)
//     for interactive levels like /home.
export { BaseCursor } from './base-cursor';
export { Crosshair } from './crosshair';
export { Ring } from './ring';
export { LaserPointer } from './laser-pointer';
export { LookAtCursor } from './look-at-cursor';
export type { Interactable } from './look-at-cursor';
