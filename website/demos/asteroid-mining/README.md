# Asteroid mining

The world of the film SEED, played from inside its robot. The world is the film's own
(`youtube/examples/marble3story/seed/scene/src/world`); the homepage's backdrop is built from the
same `world.ts`.

## Controls

| Desktop | Touch | Does |
| --- | --- | --- |
| W A S D, mouse | left stick, swipe | walk, look |
| Space | ↑ | jump (ledges up to two blocks are walked up) |
| hold left button | hold FIRE | fire the mining lance |
| walk close | walk close | collect crystals (they drift in from 12 units) |
| M / B | – | sound / head bob on or off |
| Esc, then Controls or Back | Controls or Back | pause, leave |

Entering is the play page's Start button: that click locks the pointer and starts the sound.
Leaving is Esc (frees the pointer and stops the beam), then Back. Head bob is off when the system
asks for reduced motion.

## Performance

- Target: 60 fps on a desktop or laptop GPU at the window's size, the play page capping the
  device pixel ratio at 1.5. Measured on an Apple M1, production build, 1280 × 720: 60 fps while
  mining.
- Terrain blocks within 44 units of the camera are bevelled (44 triangles), farther ones plain
  boxes (12); a cut redraws only the 16 × 16 column chunks it touched.
- At most 44 thrown blocks and 80 loose crystals are Bullet bodies at once; a thrown block goes
  after 9 seconds.
- Phones get a 1024 shadow map instead of 2048. The homepage backdrop draws 30 frames a second at
  no more than 1.25 device pixels, and only while the tab is visible.

## Limits

The ground is a height map: a column is cut from its top, so hills are dug from above and the
side, never tunnelled, and no column goes more than 14 blocks below where it started.
