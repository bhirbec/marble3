# SEED: a Marble3 story

A series of short films made in Marble3, each satisfying alone, each leaving the world further on.
`docs/story.md` is how a story is made; this is what this one is, so the next episode does not start
from a blank page.

```text
scene/                 one Vite project for the whole series, on the published marble3 package
  src/world/           the world every episode shares: asteroid, sky, look, capsule, robot, swarm, sign
  src/ep1/             episode 1: episode.ts (what happens), story.json (when, in bars of its score)
  public/sky/          the Milky Way cube map (CREDITS.md)
ep1/                   episode 1's director (shots, the Short's cut, titles, sound) and its two plans
v2/                    the film's second cut: a plan naming the same director's `v2` edition
```

## The premise

A palm-sized capsule falls onto a quiet asteroid. It is a seed, but a technological one: it carries a
core that can read rock and rearrange it. Each episode the seed's creations do one new thing to the
asteroid, and the asteroid, which is not as dead as it looks, does one thing back.

## The world's rules

- **The asteroid** is Marble3's `VoxelTerrain` with its own height function: a small round world, a
  level basin ringed by hills, grey regolith under a low hard sun and the Milky Way. One unit is one
  block. What a story removes from the ground is chosen before the ground is drawn (`Asteroid.loose`),
  so a hill that is eaten in one episode stays eaten.
- **Two neon colours, Marble3's own.** Pink (`#ff3d8b`) is the seed's will: the core, the edges of a
  block it has claimed, a voxel locking home. Cyan (`#3de0ff`) is its tooling: the scan ring, refined
  voxels in flight, the lance, ore. Gold (`#ffe14d`) belongs to the asteroid. Nothing else glows.
- **Rock is big and rough, technology is small and exact.** A block of the ground is 1 unit; a
  refined voxel is 0.2. The capsule is the one smooth object in the world.
- **The brand is furniture.** `MARBLE3.DEV` and `3D GAME ENGINE` are on the capsule's hull, printed
  like a probe's markings, and on the claim sign the swarm builds beside the robot. No end card.
- **What moves how.** The seed's works are authored: written as functions of time in the scene. What
  merely falls is Bullet's: the capsule's landing, stones, dropped and cut blocks. `layout()` lists
  both and every run's provenance repeats it. Never caption authored motion as physics.
- **Scale by lens.** The capsule is filmed close, low and with a shallow focus; the robot from below,
  against the sky; the world from far enough to see it is small.

## Characters

- **The capsule** (`world/capsule.ts`): a white ceramic pod on a dark hull. Six panels, a hatch,
  three legs, an iris, a cradle. It stays where it landed, open, at the robot's feet.
- **The core** (`Core`): a lit marble in three rings. From episode 1 it is the robot's heart.
- **The Prospector** (`world/robot.ts`): about 14 units tall, built of some 12,000 voxels on a jointed
  rig. Its right forearm is the lance, an oversized mining tool; its left hand is a claw. It does not
  speak. It looks at things before it acts on them.
- **The asteroid**: silent until the end of episode 1.

## Episode 1, "Landfall" (3:40)

The score is TeknoAXE's "All for Science" (CC BY 4.0), and its sections are the chapters:

| Score | Bars | Story |
|---|---|---|
| Quiet intro | 0 to 16 | The world. A glint. The capsule comes in, lands, bounces, rolls, lies still. |
| Light build | 16 to 31 | It wakes on the first beat: lights, legs, the hatch, six panels, the iris, the core. |
| One bar out | 31 | The core, close, holding its breath. |
| Drop | 32 to 64 | The scan ring. One block lifts, then the hills let go: a crown turns over the core, and a helix pours from it, building the Prospector from the feet up. |
| Breakdown | 64 to 80 | The crown lets go and its leftovers fall. The sign is built. The robot wakes, looks at its hand, at its lance. |
| Final drive | 80 to 96 | It fires. The first cut: rock falls, ore shows. |
| Quiet outro | 96 to 110 | Deep in the cut something lights gold, and a ring comes back across the ground. |

The Short (48 s) is bars 24 to 48 of the same score: the landing and the opening in sixteen seconds,
the scan on the drop, the build, the robot, the sign, the first shot.

## The second cut

`v2/film.plan.json` is the film again, 3:08, made to stand on its own. What differs from the first:

- **A 32 s opening, not 64.** The world, the capsule in space, the landing and the capsule alone are
  14 s; waking to the core is 18 s, its slow mechanisms at twice their pace. The score starts at its
  bar 16, so the scan is on the drop as before and everything after it is the first cut's.
- **No series, no episode.** It opens on a place, `ASTEROID M3-327`, an invented rock among Jupiter's
  trojans at their real distance from the sun, and closes on the two credits the licences ask for.
- **The marking is whole and held.** The hull's address was painted wider than its texture and read
  `MARBLE3.DE`; each line is now fitted, and the shot faces it for four seconds.
- **The sky is far.** The Milky Way is an arch 23 degrees up behind the robot instead of a core on the
  horizon, drawn dimmer and sharper under 9,000 pinpoint stars that follow its band. The closing shot
  pulls straight back with the lens held on one direction, so the ground slides and the sky stays.

The capsule's marking and the sky are the world's, so the first cut's plans would film them too.

## Where it goes next

- **Episode 2, "The Vein".** The gold light pulses under the hill. The Prospector follows it down,
  cutting a stair into the rock; what it uncovers is laid out, not random: worked stone. It builds
  its first tool that is not a weapon, a second, smaller machine, from the ore. The asteroid answers
  again, nearer.
- **Episode 3, "Signal".** The two machines raise a mast from the sign's posts. They send. The last
  shot is the sky: a second glint, and it is not theirs.
- **Later.** The seed was not the first thing to land here. Whose stonework it is, and whether the
  seed was sent to find it, is the series' question; keep it a question for as long as it carries.

Each episode needs: one new thing the machines do, one answer from the asteroid, one place the brand
sits in the world, and a score whose sections can be its chapters.

## Reusing it

A new episode is `scene/src/epN/` (an episode class beside `Landfall`, its `story.json`), an entry in
`main.ts`, and `epN/` with a director and two plans. The world modules take no times: the episode
decides when. Keep the ground's cuts cumulative by starting from the last episode's `loose` list.
