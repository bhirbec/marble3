# Physics playground

Every primitive body falling onto a grid floor: a `Sphere`, a `Box`, an `Icosahedron` and a
`Torus` (both convex hulls), plus two visual-only procedural fractals. Walk among them —
click to grab the mouse, <kbd>WASD</kbd> + <kbd>Space</kbd>, and look at things with the
cursor.

<ClientOnly><LiveDemo demo="physics-playground" /></ClientOnly>

## The whole game

<<< @/demos/physics-playground.ts

Things to notice:

- `fps.add(...)` is the only registration step — a `Sphere` is in the scene *and* the
  physics world after one call.
- The fractals are plain `THREE.Mesh` objects added to `fps.scene` directly: anything
  Three-only can bypass the entity system entirely.
- `LookAtCursor` is added like any entity; it ticks itself in the entity loop.
