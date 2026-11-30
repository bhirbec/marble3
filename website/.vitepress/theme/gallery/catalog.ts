import type { MountExample } from '../../../demos/example';

/* The gallery's examples in display order. Each lives in demos/<id>/ and exports `mount`. */

export type Entry = {
  id: string;
  title: string;
  blurb: string;
  /** What it shows of the engine, for the overview. */
  shows: string;
  /** Extra controls once you play, beyond walking and looking. */
  keys?: string;
};

export const EXAMPLES: Entry[] = [
  { id: 'space-world', title: 'Space world', blurb: 'Walk out to the planets and shove the weightless asteroids drifting by the spawn.', shows: '`GraphicEntity` orbits, billboard labels, weightless rigid bodies' },
  { id: 'solar-system', title: 'Solar system', blurb: 'The real planet textures circling the Sun. Drag to orbit, click a planet for its facts.', shows: '`Game` orbit scene, texture loading, HUD dialog, raycast picking' },
  { id: 'block-world', title: 'Block world', blurb: 'Moss, soil and glowing crystal veins. Dig a column down, build one up, roll a new island.', shows: '`VoxelTerrain` with a `MaterialMap`, live terrain edits, pixel textures', keys: 'Click or Q digs · right click or E builds' },
  { id: 'asteroid-world', title: 'Asteroid world', blurb: 'A grey voxel rock under a turning nebula, with neon orbs hopping in low gravity. Catch them.', shows: 'Per-body gravity, impulses, collision callbacks, HUD score' },
  { id: 'physics-playground', title: 'Physics playground', blurb: 'Every primitive body falling onto a grid, with two procedural fractals to walk around.', shows: '`FPS`, `Player`, every primitive and convex-hull body' },
  { id: 'voxel-world', title: 'Voxel world', blurb: 'A simplex-noise island under a night sky, its physics streamed in as you walk.', shows: '`VoxelTerrain`, skybox, streamed physics' },
  { id: 'board-scene', title: 'Board scene', blurb: 'A board seen from above and the slot-based HUD: score, hint, button and a dialog.', shows: '`Game` + the HUD: score, hint, button, dialog' },
];

const modules = import.meta.glob<{ mount: MountExample }>('../../../demos/*/index.ts');

export const loadExample = async (id: string): Promise<MountExample> => {
  const load = modules[`../../../demos/${id}/index.ts`];
  if (!load) throw new Error(`no example "${id}"`);
  return (await load()).mount;
};
