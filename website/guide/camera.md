---
description: "Camera moves in Marble3: travel, orbit and pan as functions of time, shots on a CameraTimeline, a CameraRig that plays or seeks them, following a subject, and framing one to fit the picture."
---

# Camera moves

`marble3/camera` moves a camera on purpose: a fly-through for a menu, a cut-scene, a replay, a
turntable, a trailer filmed frame by frame. It is three things, each usable without the next.

- A **move** is a function: the camera's pose at any point of its length. `travel`, `orbit` and
  `pan` make moves; any function of the same shape is one too.
- A **`CameraTimeline`** puts moves end to end as shots on one clock.
- A **`CameraRig`** puts a camera where the timeline says, by playing it or by seeking it.

Nothing keeps state from one moment to the next, so a time can be asked for in any order. That is
what makes the same timeline play in a game and seek in a capture.

```ts
import { CameraRig, CameraTimeline, orbit, pan, travel } from 'marble3/camera';

const shots = new CameraTimeline([
  // A dolly in: a curve through three keys.
  { name: 'approach', duration: 4, move: travel([
    { position: [0, 3, 30], target: [0, 2, 0], fov: 50 },
    { position: [6, 2, 16], target: [0, 2, 0] },
    { position: [4, 2, 9],  target: [0, 3, 0], fov: 38 },
  ]) },
  // Half a turn round the tower, rising.
  { name: 'reveal', duration: 6, move: orbit({ center: [0, 4, 0], radius: [9, 14], azimuth: [1.2, 4.3], height: [0, 6] }) },
  // A tilt up it from where the camera stands.
  { name: 'tilt', duration: 3, move: pan({ position: [10, 1.6, 0], from: [0, 1, 0], to: [0, 14, 0] }) },
]);

const rig = new CameraRig({ timeline: shots, loop: true });
fps.add(rig);                       // it takes the view on its first update
```

## Moves

| | |
| --- | --- |
| `travel(keys, { easing, fov })` | through `keys` (`position`, `target`, optional `fov`), evenly spaced. Two keys are a straight line; more are a curve that passes through each one. One key is a held shot |
| `orbit({ center, radius, azimuth, height, fov, lookOffset, easing })` | round `center` from one azimuth to another (radians, from +x towards +z). `radius`, `height` and `fov` take a number or a `[from, to]` pair, which makes a spiral or a crane |
| `pan({ position, from, to, fov, easing })` | the camera stays put and its look turns from one point to the other at a steady angular speed |

A move is `(u, out) => pose`, with `u` from 0 at its start to 1 at its end, so writing your own is
one function:

```ts
import { frameSubject, type CameraMove } from 'marble3/camera';

// Pull back until the whole arena fits, whatever the window's shape.
const pullBack: CameraMove = (u, out) =>
  frameSubject(arena, { direction: [0.5, 0.6, 1], fov: 50, aspect: rig.camera.aspect, margin: 0.5 + u }, out);
```

`easing` is `'glide'` (the default), `'linear'`, `'in'`, `'out'`, `'inOut'` or your own function of
0..1. `glide` eases in and out but is never at rest: two moves cut together do not stop dead at the
cut, where `inOut` would. `ease(u, easing)` is the same curve for your own code.

## Shots

A shot is a move and its place on the clock: a `duration`, or an `end`; a `start` only when the
first shot does not begin at 0. Shots must follow one another. Where one ends the next begins, and
that is a cut.

```ts
shots.at(7.5);          // the pose at 7.5 s: { position, target, fov }
shots.shotAt(7.5).name; // 'reveal'
shots.shot('tilt');     // its start and end, to place a sound or a title on
```

Three options make a shot depend on more than its move:

- `follow: subject` makes the camera travel with a subject: the move's position and target become
  offsets from it. A chase camera is a one-key `travel` that follows.
- `track: subject` keeps the camera where the move puts it and adds the subject to its target
  only: a pan that holds a moving thing in frame.
- `sway: 0.03` adds a hand's worth of movement, in world units, so a held shot is not a still.

A subject is an `Object3D` (an entity's `three`), read where it is at that moment, or a function
`(time, out) => position`. Give the function when a seek must be exact whatever the scene is doing.

## The rig

`CameraRig` is an entity. Added to an `FPS` it sets [`viewCamera`](/guide/game-loop#custom-rendering-hooks)
to its camera on its first update, keeps that camera's aspect on the canvas's, and gives the view
back when it is removed or the game is disposed.

```ts
rig.play(shots);        // from the start; play(shots, 4) from 4 s
rig.pause(); rig.resume();
rig.seek(7.5);          // the camera is at 7.5 s, whatever came before
rig.onEnd = () => fps.remove(rig);   // a timeline that does not loop ends once
```

`update(delta)` plays forward by `delta * rate`; the `FPS` loop calls it. `seek(time)` is for a
scrubber, a replay, or a capture that renders one frame per step: `rig.seek(frame / 60)` gives the
same picture on every run.

To drive a camera you already have (a `Game`'s, or the one a preview draws through), hand it over
and call the rig yourself:

```ts
const rig = new CameraRig({ camera: game.camera }).play(shots);
game.orbit.enabled = false;
game.onFrame = (delta) => rig.update(delta);
```

## Framing

`frameSubject(subject, { direction, fov, aspect, margin })` is the pose from which all of a
`Box3`, a `Sphere` or a list of points is in the picture, standing on `direction` from its centre.
It fits the narrower of the two fields of view, so the same call frames a tall phone picture and a
wide one. `rig.apply(pose)` puts the camera there.

The [crate field](/examples/#crate-field) example tours with all of the above: an orbit, a travel
down a row, a pan across the rain and a pull back that fits the field to the preview's shape.
