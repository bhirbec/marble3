---
description: "How a Marble3 game runs: BaseGame, Game for orbit scenes without physics, FPS for physics worlds, the render loop's hooks, and tearing a game down with disposeGame."
---

# Games and the loop

Three classes, one contract: **a game is a function that returns an `HTMLElement`.**

## BaseGame

`BaseGame` owns what every scene needs: a `WebGLRenderer` (shadows enabled), a
`CSS2DRenderer` label overlay, a `PerspectiveCamera`, `OrbitControls`, a `Scene`, an FPS
`stats` widget, and a [HUD](/guide/hud). You rarely instantiate it directly — use one of its
two subclasses.

## Game — orbit scenes, no physics

For board games and display scenes: no physics world, no player.

```ts
const game = new Game();
game.scene.add(...);
game.onFrame = (delta) => { /* per-frame animation */ };
const el = game.start(x, y, z);   // positions the camera, starts the loop
```

`start(x, y, z)` aims the camera at `(x, 0, z)` from a position derived from the arguments,
installs the render loop and resize handler, and returns the container — with the HUD already
attached. Orbit controls exist but you decide whether they're enabled.

## FPS — physics worlds

`new FPS()` creates a [Bullet](https://github.com/bulletphysics/bullet3) dynamics world and arms the [loading screen](/guide/loading-and-assets)
before any of your code can request an asset. `new FPS({ physics: url })` has the room at that
address simulate the world instead: the same class, the same loop, see
[Remote physics](/guide/remote-physics). Then:

- `fps.add(entity)` / `fps.remove(entity)` — put entities in and out of the scene **and** the
  physics (`fps.physics`; locally, anything implementing `registerPhysics`/`unregisterPhysics`
  is wired into the world).
- `fps.start(player)` — the playable form: advances the physics (locally, a fixed 60 Hz step and
  the collision callbacks), updates every entity, renders.
- `fps.start({ camera })` — the same world watched through a fixed camera, for scenes where
  nobody walks (a demo reel, a menu background).
- `fps.pause()` / `fps.resume()` — freeze and unfreeze simulation + entity updates (rendering
  continues). The loading gate uses this.

The physics step is budgeted: at most 2 substeps per frame and a capped delta, so an
overloaded machine (or a backgrounded tab) degrades to slow motion instead of spiraling into
a frozen catch-up loop.

## Custom rendering hooks

All optional, all plain fields. `Game` calls the first and `FPS` the other three; in an `FPS`,
per-frame logic goes in an entity's `update()`.

| Hook | Called by | When to set it |
| --- | --- | --- |
| `onFrame(delta)` | `Game` | per-frame game logic without owning the loop |
| `renderFrame(scene, camera)` | `FPS` | route the frame through an `EffectComposer` (bloom, post) |
| `viewCamera` | `FPS` | render (and project CSS2D labels) through a different camera than the player's. A [`CameraRig`](/guide/camera) sets it for you |
| `onResizeHook(w, h)` | `FPS` | resize companion resources (a composer target, a HUD canvas) |

## Teardown

`disposeGame(rootEl)` looks up the game behind a container element (or any wrapper that
contains one) and disposes it: stops the loop, removes every entity, frees the [Bullet](https://github.com/bulletphysics/bullet3) world
and the WASM objects it owns. It is idempotent. Always call it when unmounting — the render
loop does not stop on its own.
