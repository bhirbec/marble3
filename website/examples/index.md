# Examples

Every example runs **the real engine, in this page** — the site consumes `wasmotion` as an
npm package exactly the way your app would. Click ▶ and the demo takes over the screen;
<kbd>Esc</kbd> or ✕ closes it (in FPS demos, press <kbd>Esc</kbd> once to release the mouse,
again to close).

| Example | What it shows |
| --- | --- |
| [Space world](/examples/space-world) | `GraphicEntity` orbits, billboard labels, weightless rigid bodies |
| [Physics playground](/examples/physics-playground) | `FPS`, `Player`, every primitive body, look-at cursor |
| [Voxel world](/examples/voxel-world) | `VoxelTerrain`, skybox, streamed physics |
| [Fractal garden](/examples/fractal-garden) | `Game` (orbit scene), `stageBackdrop`, `onFrame` |
| [Board scene](/examples/board-scene) | `Game` + the slot-based HUD: score, hint, button, dialog |

The source for each demo lives in the site repo under `website/demos/` — each is a single
file exporting `createGame(): HTMLElement`, the engine's whole integration contract.
