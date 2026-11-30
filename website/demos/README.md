# Examples

One directory per example, each self-contained: its scene, its content, its assets, their credits
and its own teardown. Nothing here imports from another example's directory; the only shared file is
`example.ts`, the contract.

```
demos/
  example.ts          the contract (and playerAtCamera, the usual `play`)
  <id>/index.ts       exports `mount`
  <id>/*.ts           whatever that example needs: content, entities, painted textures
  <id>/assets/        the files it loads (imported, so Vite bundles them; nothing is fetched elsewhere)
  <id>/credits.ts     whose those files are and under what licence, shown with the example
```

`mount({ still })` builds the world and returns an `ExampleWorld`:

| field | |
| --- | --- |
| `game`, `element`, `camera` | the `FPS` or `Game`, what its `start()` returned, the camera it draws through |
| `tour(seconds)` | moves the camera while nobody plays |
| `play()` | adds the player and returns what removes it; absent for orbit scenes |
| `dispose()` | frees what `disposeGame` does not (materials a terrain shares, a sky that is not an entity) |

The site's stage (`.vitepress/theme/gallery/stage.ts`) does the rest. On the examples page it sizes
the renderer to the preview box, tours, takes no input and pauses off screen. On the play page
(`play/<id>`, the whole window) it calls `play` straight away — the player's keys, pointer lock and
touch stick listen on the whole document, which only that page can give them. Leaving either calls
`disposeGame`, then `dispose`. Examples are started with `fps.start({ camera })` for that reason:
the player arrives later.

To add one: a directory with an `index.ts` exporting `mount`, an entry in
`.vitepress/theme/gallery/entries.ts` (its play page follows from it), a section in
`examples/index.md` with `<ExampleStage id="<id>" />`, and its anchor in
the sidebar (`.vitepress/config.ts`).
