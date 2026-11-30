# Solar system

The Sun, the eight planets and the Moon with their real surface maps, circling on their orbits.
The camera tours the system until you drag to orbit it; click or tap a planet and the HUD opens
its facts. Full screen adds wheel and pinch zoom.

The scene is backported from the walkable Solar System in [Maomi](https://maomi.ai), the
educational game this engine was first written for: its sizes, its square-root distances and its
facts. The planet textures are [Solar System Scope](https://www.solarsystemscope.com/textures/)'s,
under CC BY 4.0 (see [credits](/credits)). The same orrery turns behind the homepage.

<ClientOnly><ExampleStage id="solar-system" /></ClientOnly>

## The whole game

<<< @/demos/solar-system/index.ts

The orrery is plain Three.js, so the homepage's world can hold it too:

<<< @/demos/solar-system/system.ts

Things to notice:

- A `Game` is the engine without physics: `onFrame` advances the orbits, `orbit` is three's
  `OrbitControls` on the canvas, and `hud.dialog` shows a planet's facts over a dimmed world.
- Picking is an ordinary `THREE.Raycaster` from the click through `game.camera`; a press that
  moved more than a few pixels was a drag, not a click.
- `bodies.ts` is content, kept apart from the code that draws it.
