# Space world

A walkable Solar System under a starfield: the Sun and eight planets orbiting it on yellow
rings, Earth's Moon circling Earth, and a name floating over each. A drift of weightless
asteroids hangs between you and the Sun — walk into them and Bullet sends them tumbling. Press
**Explore**, then click to grab the mouse, <kbd>WASD</kbd> + <kbd>Space</kbd>; on a phone, the stick
and swipe-look.

Nothing is to scale: distances follow the square root of the real ones, so Neptune is a long
walk rather than a lifetime.

<ClientOnly><ExampleStage id="space-world" /></ClientOnly>

## The whole game

<<< @/demos/space-world/index.ts

Things to notice:

- Planets are `GraphicEntity` subclasses — visuals with an `update(delta)` that moves them along
  their orbit. They have no physics body, so the player walks straight through them.
- The asteroids are `Icosahedron` rigid bodies. Setting each one's gravity to zero *after*
  `fps.add()` (adding a body gives it the world's gravity) leaves them floating until the
  player's capsule pushes them.
- The floor is a bare `PhysicEntity` with a `btStaticPlaneShape` from `wasmotion/bullet` and no
  geometry: something to stand on that draws nothing.
- `BillboardLabel` and `outlinedTextTexture` from `wasmotion/billboard` draw the names; each
  planet turns its label to the camera in its own `update`.
- Every texture is painted on a canvas at start-up, so the file runs without any assets.
