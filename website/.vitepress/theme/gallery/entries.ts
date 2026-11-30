/* The examples, as plain data: the previews, the play pages and their route lists
   (play/[id].paths.ts, examples/[id].paths.ts) read it. Each lives in demos/<id>/. */

export type Entry = {
  id: string;
  title: string;
  /** How to play, on the play page. */
  controls: { desktop: string; touch: string };
};

const WALK = { desktop: 'Click to look around · WASD moves · Space jumps · Esc frees the mouse', touch: 'Left stick moves · swipe to look · Jump on the right' };
const ORBIT = { desktop: 'Drag to orbit · scroll to zoom', touch: 'Drag to orbit · pinch to zoom' };

export const EXAMPLES: Entry[] = [
  { id: 'solar-system', title: 'Solar system', controls: { desktop: `${ORBIT.desktop} · click a planet`, touch: `${ORBIT.touch} · tap a planet` } },
  { id: 'asteroid-world', title: 'Asteroid world', controls: WALK },
  { id: 'block-world', title: 'Block world', controls: { desktop: `${WALK.desktop} · click or Q digs · right click or E builds`, touch: `${WALK.touch} · Dig and Build at the top` } },
  { id: 'board-scene', title: 'Board scene', controls: { desktop: `${ORBIT.desktop} · press +1`, touch: `${ORBIT.touch} · tap +1` } },
];
