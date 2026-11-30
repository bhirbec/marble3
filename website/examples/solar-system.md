# Solar system

The Sun, the eight planets and the Moon with their real surface maps, circling on their orbits.
The preview tours the system; press **Play** to orbit and zoom it yourself, and click or tap a
planet for its facts.

The scene is backported from the walkable Solar System in [Maomi](https://maomi.ai), the
educational game this engine was first written for: its sizes, its square-root distances and its
facts. The planet textures are [Solar System Scope](https://www.solarsystemscope.com/textures/)'s,
under CC BY 4.0 (see [credits](/credits)). The same orrery turns behind the homepage.

<ClientOnly><ExampleStage id="solar-system" /></ClientOnly>

## Source

The example is one folder, [`website/demos/solar-system/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/solar-system): [`index.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/solar-system/index.ts) (the game), [`system.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/solar-system/system.ts) (the orrery, also behind the homepage), [`bodies.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/solar-system/bodies.ts) (sizes, distances and facts).

Things to notice:

- A `Game` is the engine without physics: `onFrame` advances the orbits, `orbit` is three's
  `OrbitControls` on the canvas, and `hud.dialog` shows a planet's facts over a dimmed world.
- Picking is an ordinary `THREE.Raycaster` from the click through `game.camera`; a press that
  moved more than a few pixels was a drag, not a click.
- `bodies.ts` is content, kept apart from the code that draws it.
