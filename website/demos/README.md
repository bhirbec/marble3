# Examples

One directory per example, each self-contained: its scene, its content, its textures and its own
teardown. Nothing here imports from another example's directory; the only shared file is
`example.ts`, the contract.

```
demos/
  example.ts          the contract (and playerAtCamera, the usual `play`)
  <id>/index.ts       exports `mount`
  <id>/*.ts           whatever that example needs: data, textures, a sky
```

`mount({ still })` builds the world and returns an `ExampleWorld`:

| field | |
| --- | --- |
| `game`, `element`, `camera` | the `FPS` or `Game`, what its `start()` returned, the camera it draws through |
| `tour(seconds)` | moves the camera while nobody plays |
| `play()` | adds the player and returns what removes it; absent for orbit scenes |
| `dispose()` | frees what `disposeGame` does not (materials a terrain shares, a sky that is not an entity) |

The site's stage (`.vitepress/theme/gallery/stage.ts`) does the rest: it sizes the renderer to
its box, pauses the world off screen, calls `play` only in full screen — the player's keys,
pointer lock and touch stick listen on the whole document — and on leaving calls `disposeGame`,
then `dispose`. Examples are started with `fps.start({ camera })` for that reason: the player
arrives later.

To add one: a directory with an `index.ts` exporting `mount`, an entry in
`.vitepress/theme/gallery/catalog.ts`, and a page in `examples/` with
`<ClientOnly><ExampleStage id="<id>" /></ClientOnly>`.
