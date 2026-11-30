# Asteroid world

A cratered field of grey voxels under a slowly turning nebula, where neon wireframe orbs hop in
the low gravity. Press **Play**, walk into an orb to collect it, and every fifth one doubles
your speed. Catch them all and a new wave falls.

This is Maomi's Asteroid world, backported. In Maomi each orb asked a quiz question from its
content service; here the orbs are the game. Its sky was a Milky Way skybox with no licence on
record, so this one is painted at start-up instead.

<ClientOnly><ExampleStage id="asteroid-world" /></ClientOnly>

## Source

The example is one folder, [`website/demos/asteroid-world/`](https://github.com/bhirbec/wasmotion/tree/main/website/demos/asteroid-world): [`index.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/asteroid-world/index.ts) (the game), [`sky.ts`](https://github.com/bhirbec/wasmotion/blob/main/website/demos/asteroid-world/sky.ts) (the painted sky).

Things to notice:

- Each orb gets its own gravity with `body.setGravity()` after `fps.add()` (adding a body gives
  it the world's), and an occasional `applyCentralImpulse` keeps them hopping.
- `registerCollisionCallback(orb, player, …)` fires on contact. The orb is only marked there and
  removed in the next `update`, outside Bullet's contact loop.
- The terrain streams collision bodies around every moving body, the orbs included, so they
  land on it like the player does.
