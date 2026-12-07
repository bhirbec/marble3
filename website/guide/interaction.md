---
description: "Letting players interact in Marble3: the look-at cursor and Interactable entities, shooter reticles, ray-picking characters, and speech bubbles in the world."
---

# Interaction

## The look-at cursor

`LookAtCursor` (from `marble3/cursor`) is the canonical interaction cursor: a DOM
crosshair that raycasts through screen center every frame, focuses whatever interactable it
lands on, and clicks it.

```ts
const cursor = new LookAtCursor(player);
fps.add(cursor);   // it's a GraphicEntity — the entity loop ticks it
```

## Interactable

Interaction is duck-typed — implement the capability interface on any entity:

```ts
import type { Interactable } from 'marble3/cursor';

class Portal extends Box implements Interactable {
  interactRange = 6;                       // meters; beyond it, no focus
  onCursorEnter() { /* glow on */ }
  onCursorLeave() { /* glow off */ }
  onCursorSelect(player: Player) { /* clicked */ }
}
```

The cursor resolves the physics hit back to the entity via the id stamped on its collision
shape, checks range, and drives enter/leave/select. The crosshair grows when something is
focused — the visual cue that a click will land.

Because the interfaces are structural (no base class), they survive hot module reloads:
an entity from an old module version still duck-types correctly.

## Shooter reticles

For hitscan games, two lighter cursors:

- `Crosshair` — an SVG reticle that tints when the center ray hits anything.
- `LaserPointer` — a `THREE.Line` from the camera into the world, ending at the hit point.

Both build on the same `raycastFromCamera` path as the look-at cursor — one raycasting
implementation across the engine.

## Characters are ray-pickable too

A character is a rigid body like any other, so the same ray finds it: an NPC that implements
`Interactable` is focused and clicked like a door.

## Speech bubbles

`SpeechBubble` (from `marble3/bubble`) is an in-world HTML bubble (CSS2D): text and
optional choice buttons, anchored above an entity — the engine's primitive for dialogue.
The CSS2D overlay is pointer-transparent; a bubble with buttons re-enables pointer events
on itself.
