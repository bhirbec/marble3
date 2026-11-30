/* The examples in display order, as plain data: the gallery, the play pages' route list
   (play/[id].paths.ts) and the source links all read it. Each lives in demos/<id>/. */

export type Entry = {
  id: string;
  title: string;
  blurb: string;
  /** What it shows of the engine, for the gallery. */
  shows: string;
  /** How to play, on the play page. */
  controls: { desktop: string; touch: string };
};

const WALK = { desktop: 'Click to look around · WASD moves · Space jumps · Esc frees the mouse', touch: 'Left stick moves · swipe to look · Jump on the right' };
const ORBIT = { desktop: 'Drag to orbit · scroll to zoom', touch: 'Drag to orbit · pinch to zoom' };

export const EXAMPLES: Entry[] = [
  { id: 'solar-system', title: 'Solar system', blurb: 'The real planet textures circling the Sun. Orbit it and click a planet for its facts.', shows: '`Game` orbit scene, texture loading, HUD dialog, raycast picking', controls: { desktop: `${ORBIT.desktop} · click a planet`, touch: `${ORBIT.touch} · tap a planet` } },
  { id: 'asteroid-world', title: 'Asteroid world', blurb: 'A grey voxel rock under a turning nebula, with neon orbs hopping in low gravity. Catch them.', shows: 'Per-body gravity, impulses, collision callbacks, HUD score', controls: WALK },
  { id: 'block-world', title: 'Block world', blurb: 'Moss, soil and glowing crystal veins. Dig a column down, build one up, roll a new island.', shows: '`VoxelTerrain` with a `MaterialMap`, live terrain edits, pixel textures', controls: { desktop: `${WALK.desktop} · click or Q digs · right click or E builds`, touch: `${WALK.touch} · Dig and Build at the top` } },
  { id: 'board-scene', title: 'Board scene', blurb: 'A board seen from above and the slot-based HUD: score, hint, button and a dialog.', shows: '`Game` + the HUD: score, hint, button, dialog', controls: { desktop: `${ORBIT.desktop} · press +1`, touch: `${ORBIT.touch} · tap +1` } },
];

export const SOURCE = 'https://github.com/bhirbec/wasmotion/tree/main/website/demos';
