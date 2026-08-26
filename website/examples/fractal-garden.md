# Fractal garden

A `Game`-class scene — no physics, no player. Two procedural fractals turn slowly on a lit
stage; drag to orbit, scroll to zoom.

<ClientOnly><LiveDemo demo="fractal-garden" /></ClientOnly>

## The whole game

<<< @/demos/fractal-garden.ts

Things to notice:

- `Game.start(x, y, z)` positions the camera and starts the loop — the returned element is
  the whole game.
- `onFrame` is per-frame logic without owning the render loop.
- `stageBackdrop` paints `scene.background` — a lit stage instead of a flat clear color.
