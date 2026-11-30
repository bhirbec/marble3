# Physics playground

Every primitive body falling onto a grid floor: a `Sphere`, a `Box`, an `Icosahedron` and a
`Torus` (both convex hulls), plus two visual-only procedural fractals. Press **Explore** and
walk among them: click to grab the mouse, <kbd>WASD</kbd> + <kbd>Space</kbd>.

<ClientOnly><ExampleStage id="physics-playground" /></ClientOnly>

## The whole game

<<< @/demos/physics-playground/index.ts

Things to notice:

- `fps.add(...)` is the only registration step — a `Sphere` is in the scene *and* the
  physics world after one call.
- The fractals are plain `THREE.Mesh` objects added to `fps.scene` directly: anything
  Three-only can bypass the entity system entirely.
