# Board scene

The board-game recipe: a `Game` looked at from above and the slot-based HUD doing the rest —
a score line up top, a blinking hint, a button below the board, and a dialog when you win.

<ClientOnly><LiveDemo demo="board-scene" /></ClientOnly>

## The whole game

<<< @/demos/board-scene.ts

Things to notice:

- Every HUD call upserts by id — `hud.text('score', …)` is called on every click and just
  rewrites the line.
- `--hud-gap` positions `above-center`/`below-center` relative to the board's size; the
  game knows how big its board is, the HUD doesn't.
- The dialog takes the pointer while open; the world underneath is dimmed and unclickable.
