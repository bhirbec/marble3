---
description: "Marble3's first-person Player: desktop pointer-lock and touch controls, how it picks between them, the camera, respawning, and suspending input for menus."
---

# Player and controls

`Player` (from `marble3/player`) is a `CharacterEntity` with a capsule body, a camera,
an [Inventory](/guide/hud#inventory), and an input controller it picks by itself.

```ts
const player = new Player({ camera });
player.position = new THREE.Vector3(0, 1, 0);
fps.add(player);
const el = fps.start(player);
```

Options: `radius` (capsule radius, default 0.4), `height` (the capsule feet to crown, default
1.8), `eyeHeight` (the camera above the feet, default 2), `walkSpeed` (default 6 units/s),
`jumpSpeed` (default 6), `stepHeight` (the tallest ledge walked up without jumping, default 0) and
`forceTouch` to override the input autodetection. A giant is the same player with other numbers:
the [Asteroid mining](/examples/#asteroid-mining) robot is `{ radius: 2, height: 13.6,
eyeHeight: 13, stepHeight: 2.2 }`.

## Desktop

`DesktopController`: the first movement key grabs the mouse (`PointerLockControls`; with a
[look-at cursor](/guide/interaction) in the world, a click on the canvas grabs it too), then
<kbd>WASD</kbd> to walk, mouse to look, <kbd>Space</kbd> to jump. Releasing pointer lock
(<kbd>Esc</kbd>) stops movement — a game that wants a "click to play" prompt can watch
`player.inputController.isLocked()`.

## Touch

`MobileController`: a left-side stick to walk, swipe anywhere else to look, a jump button.
No pointer lock involved — a touchscreen has no cursor to capture.

## Which one you get

```ts
export const TOUCH_ENABLED = /* coarse pointer, or ontouchstart, or ?touch in the URL */
```

`TOUCH_ENABLED` is evaluated once per page load. Appending `?touch` to any URL forces the
touch controls on desktop — the easiest way to develop them. Per-instance, pass
`new Player({ camera, forceTouch: true })`.

## The camera is not parented

The camera is deliberately **not** a child of the player's body: `PointerLockControls` owns
the camera's world orientation, and nesting it under a yawing body would compose two yaws.
The player syncs the camera's *position* to its body each frame (eye height above the capsule
center) and reads the camera's yaw back when deciding what "forward" means.

## Respawn

Fall off the world and the player teleports back to its spawn point (the first ground it
stood on) once it drops 30 units below it — a guard rail for level-building mistakes, not
a game mechanic.

## Suspending input

Modal UI (a dialog, a lesson overlay) should stop the player without tearing anything down:

```ts
import { suspendInput, restoreInput } from 'marble3/input-lock';

suspendInput(player, cursor);  // stop look/move, release pointer lock, hide the cursor
restoreInput(player, cursor);
```
