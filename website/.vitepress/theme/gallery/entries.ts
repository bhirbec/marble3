/* The examples, as plain data: the previews, the play pages and their route lists
   (play/[id].paths.ts, examples/[id].paths.ts) read it. Each lives in demos/<id>/. */

/** One line of a game's controls: the keys or gestures, each drawn as a key cap, and what they do. */
export type Control = { keys: string[]; action: string };

export type Entry = {
  id: string;
  title: string;
  /** What there is to do, in a sentence: the play page says it before the game starts. */
  goal: string;
  /** Walked in first person with the engine's Player, or looked at from outside. */
  view: 'first-person' | 'orbit';
  /** The inputs the game really reads, for a keyboard and mouse and for a touchscreen. */
  controls: { desktop: Control[]; touch: Control[] };
  /** A tutorial that builds it: its card links there. */
  tutorial?: string;
};

// What the engine's Player gives every first-person example (src/player): on a touchscreen a stick
// at the bottom left, a swipe anywhere else, and a ↑ button on the right.
const WALK: Entry['controls'] = {
  desktop: [
    { keys: ['W', 'A', 'S', 'D'], action: 'Move' },
    { keys: ['Mouse'], action: 'Look around' },
    { keys: ['Space'], action: 'Jump' },
  ],
  touch: [
    { keys: ['Left stick'], action: 'Move' },
    { keys: ['Swipe'], action: 'Look around' },
    { keys: ['↑'], action: 'Jump' },
  ],
};
const FREE: Control = { keys: ['Esc'], action: 'Free the mouse' };

const walk = (desktop: Control[], touch: Control[]): Entry['controls'] => ({
  desktop: [...WALK.desktop, ...desktop, FREE],
  touch: [...WALK.touch, ...touch],
});

export const EXAMPLES: Entry[] = [
  {
    id: 'voxel-world',
    title: 'Voxel world',
    view: 'first-person',
    goal: 'Hop from one floating block to the next. Fall off and you are put back on the first.',
    controls: walk([{ keys: ['R'], action: 'Start again' }], []),
  },
  {
    id: 'solar-system',
    title: 'Solar system',
    view: 'first-person',
    goal: 'Walk out to a planet or a spacecraft and open its facts.',
    controls: walk(
      [{ keys: ['Click'], action: 'Open what you aim at' }],
      [{ keys: ['Tap'], action: 'Open what the ring is on' }],
    ),
  },
  {
    id: 'asteroid-world',
    title: 'Asteroid world',
    view: 'first-person',
    goal: 'Collect the diamonds by walking over them. Every fifth doubles your speed.',
    controls: walk(
      [{ keys: ['Click'], action: 'Pick up the diamond you aim at' }],
      [{ keys: ['Tap'], action: 'Pick up the diamond the ring is on' }],
    ),
  },
  {
    id: 'quick-fps',
    title: 'Quick FPS',
    view: 'first-person',
    goal: 'Waves of enemies come for you. Clear one and you heal before the next.',
    controls: walk(
      [{ keys: ['Click'], action: 'Shoot, hold to keep firing' }, { keys: ['F'], action: 'Switch gun' }],
      [{ keys: ['FIRE'], action: 'Shoot, hold to keep firing' }, { keys: ['⇆'], action: 'Switch gun' }],
    ),
    tutorial: '/tutorials/build-an-fps/',
  },
  {
    // The +1 button is the game's own blinking hint, once it is on screen.
    id: 'board-scene',
    title: 'Board scene',
    view: 'orbit',
    goal: 'Score five points to win.',
    controls: {
      desktop: [{ keys: ['Drag'], action: 'Orbit the board' }, { keys: ['Scroll'], action: 'Zoom' }],
      touch: [{ keys: ['Drag'], action: 'Orbit the board' }, { keys: ['Pinch'], action: 'Zoom' }],
    },
  },
];

/** Ids an example had before, and the one it has now: their play page and section links redirect. */
export const RENAMED: Record<string, string> = { 'block-world': 'voxel-world' };
