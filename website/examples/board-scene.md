# Board scene

The board-game recipe: a `Game` looked at from above and the slot-based HUD doing the rest —
a score line up top, a blinking hint, a button below the board, and a dialog when you win. Press
**Play** to score.

<ClientOnly><ExampleStage id="board-scene" /></ClientOnly>

## Source

The example is one folder, [`website/demos/board-scene/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/board-scene): [`index.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/board-scene/index.ts) (the whole game).

Things to notice:

- Every HUD call upserts by id — `hud.text('score', …)` is called on every click and just
  rewrites the line.
- `--hud-gap` positions `above-center`/`below-center` relative to the board's size; the
  game knows how big its board is, the HUD doesn't. A percentage keeps it inside whatever box
  the game is mounted in.
- The dialog takes the pointer while open; the world underneath is dimmed and unclickable.
