/* The examples, as plain data: the previews, the play pages and their route lists
   (play/[id].paths.ts, examples/[id].paths.ts) read it. Each lives in demos/<id>/. */

export type Entry = {
  id: string;
  title: string;
  /** How to play, on the play page. */
  controls: { desktop: string; touch: string };
  /** A tutorial that builds it: its card links there. */
  tutorial?: string;
};

const WALK = { desktop: 'Click to look around · WASD moves · Space jumps · Esc frees the mouse', touch: 'Left stick moves · swipe to look · Jump on the right' };
const ORBIT = { desktop: 'Drag to orbit · scroll to zoom', touch: 'Drag to orbit · pinch to zoom' };

export const EXAMPLES: Entry[] = [
  { id: 'voxel-world', title: 'Voxel world', controls: { desktop: `${WALK.desktop} · jump from block to block · R to start again`, touch: `${WALK.touch} · jump from block to block` } },
  { id: 'solar-system', title: 'Solar system', controls: { desktop: `${WALK.desktop} · aim at a planet and click`, touch: `${WALK.touch} · tap a planet` } },
  { id: 'asteroid-world', title: 'Asteroid world', controls: { desktop: `${WALK.desktop} · walk over a diamond, or aim and click`, touch: `${WALK.touch} · walk over a diamond` } },
  { id: 'quick-fps', title: 'Quick FPS', controls: { desktop: `${WALK.desktop} · click or hold to shoot · F switches gun`, touch: `${WALK.touch} · FIRE shoots · ⇆ switches gun` }, tutorial: '/tutorials/build-an-fps/' },
  { id: 'board-scene', title: 'Board scene', controls: { desktop: `${ORBIT.desktop} · press +1`, touch: `${ORBIT.touch} · tap +1` } },
];

/** Ids an example had before, and the one it has now: their play page and section links redirect. */
export const RENAMED: Record<string, string> = { 'block-world': 'voxel-world' };
