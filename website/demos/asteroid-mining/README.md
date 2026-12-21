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

Measured on an Apple M1 in headless Chrome on its GPU (Metal), a 1512 × 945 window at 2 device
pixels, the production build; GPU time from WebGL timer queries while turning.

- The film's grade took 42 ms of GPU a frame at the play page's 1.5 device pixels with its 4×
  multisampling, 31 ms with 2× and 16 ms with 2× at 1 device pixel; its bloom alone was 15 ms at
  1.5. So the demo multisamples 2× and keeps to 1.6 million device pixels a frame, never below 1
  device pixel per CSS pixel: 60 fps (p50 16.7 ms, p99 17.7 ms) through a minute of walking,
  turning, mining and collecting.
- Mouse look is applied once a frame, by the movement of one frame's worth of time 12 ms ago
  (`lookSmoothing`): turned by each report of a 125 Hz mouse, 13% of frames (at 40 fps) turned by
  a third more or less than their neighbours; with it, none (at 60 fps).
- Terrain blocks within 44 units of the camera are bevelled (44 triangles), farther ones plain
  boxes (12); a cut redraws only the 16 × 16 column chunks it touched, and the ground's collision
  is built in 8 × 8 tiles that nearby bodies share.
- At most 44 thrown blocks and 80 loose crystals are Bullet bodies at once; a thrown block goes
  after 9 seconds, and anything that goes over the rim at once.
- Phones get a 1024 shadow map instead of 2048. The homepage backdrop draws at 1 device pixel,
  every display frame up to 75 a second (every other on phones), only while the tab is visible.

## Limits

The ground is a height map: a column is cut from its top, so hills are dug from above and the
side, never tunnelled, and no column goes more than 14 blocks below where it started.
