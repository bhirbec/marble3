/* The examples, as plain data: the previews, the play pages and their route lists
   (play/[id].paths.ts, examples/[id].paths.ts) read it. Each lives in demos/<id>/. */

/** One line of a game's controls: the keys or gestures, each drawn as a key cap, and what they do. */
export type Control = { keys: string[]; action: string };

export type Entry = {
  id: string;
  title: string;
  /** What there is to do, in a sentence: the play page says it before the game starts. */
  goal: string;
  /** What the example is, in a sentence a search result can show: its play page's description and intro. */
  about: string;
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
    id: 'asteroid-mining',
    title: 'Asteroid mining',
    view: 'first-person',
    goal: 'You are the robot from the film SEED. Cut the hills with your mining lance and collect the crystals in the ore.',
    about: "Play the robot from Marble3's film SEED: walk its asteroid in first person, cut the voxel hills with a mining lance and collect the crystals inside. Live terrain digging and Bullet physics.",
    controls: walk(
      [{ keys: ['Hold click'], action: 'Fire the mining lance' }, { keys: ['M'], action: 'Sound on or off' }, { keys: ['B'], action: 'Head bob on or off' }],
      [{ keys: ['Hold FIRE'], action: 'Fire the mining lance' }],
    ),
  },
  {
    id: 'voxel-world',
    title: 'Voxel world',
    view: 'first-person',
    goal: 'Hop from one floating block to the next. Fall off and you are put back on the first.',
    about: "A first-person voxel platformer in the browser: hop across grass blocks floating at every height. Built with Marble3's voxel terrain and Bullet physics.",
    controls: walk([{ keys: ['R'], action: 'Start again' }], []),
  },
  {
    id: 'solar-system',
    title: 'Solar system',
    view: 'first-person',
    goal: 'Walk out to a planet or a spacecraft and open its facts.',
    about: 'Walk a scaled-down Solar System in the browser: the Sun, eight planets, the Moon and Voyager 1, each with a facts card. A first-person Marble3 example.',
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
    about: 'Collect diamonds raining onto a field of voxel rubble under the Milky Way; every fifth doubles your speed. A first-person Marble3 example in the browser.',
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
    about: 'A first-person shooter in the browser: waves of walkers, flyers and a boss in an arena of pillars, with a pistol, a rocket launcher and a laser. Built with Marble3.',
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
    about: "A small 3D board game in the browser: orbit the board and score five points to win. Built with Marble3's orbit-camera Game and its HUD.",
    controls: {
      desktop: [{ keys: ['Drag'], action: 'Orbit the board' }, { keys: ['Scroll'], action: 'Zoom' }],
      touch: [{ keys: ['Drag'], action: 'Orbit the board' }, { keys: ['Pinch'], action: 'Zoom' }],
    },
  },
  {
    id: 'crate-field',
    title: 'Crate field',
    view: 'first-person',
    goal: 'Walk among two thousand crates while balls rain on them.',
    about: "Over two thousand crates and a rain of balls drawn in a handful of draw calls with Marble3's InstancedBatch, each one still a Bullet body. The tour is four shots on a CameraTimeline.",
    controls: walk([], []),
  },
];

/** Ids an example had before, and the one it has now: their play page and section links redirect. */
export const RENAMED: Record<string, string> = { 'block-world': 'voxel-world' };
