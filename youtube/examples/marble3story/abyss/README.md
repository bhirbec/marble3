# ABYSS: "The Marble Key"

A 32-second vertical Short, made to prove Marble3's camera moves on a real production. A small
submersible carries a glowing marble down to a stone gate, lets it go on the gate's chute, and the
marble rolls into its socket. The gate wakes, sheds its crust, and shows whose it is; then the
picture pulls back, and the gate is standing on a head.

```sh
cd studio33/shorts
./shorts --product-root "$PRODUCT/youtube" marble3 preview "$PRODUCT/youtube/examples/marble3story/abyss/short.plan.json" --out <scratch>
./shorts --product-root "$PRODUCT/youtube" make marble3 "$PRODUCT/youtube/examples/marble3story/abyss/short.plan.json" --out "$ART/Assets/abyss"
```

| | |
|---|---|
| `scene/src/abyss.ts` | the story: the world, who moves, and the camera |
| `scene/src/story.json` | every moment in bars of the score |
| `scene/src/world/` | the look, the voxel material with its water light, the sign |
| `director.py` | the credit line and the sound; no camera |
| `short.plan.json` | the plan: the cut, the score and where in it the Short starts |

## The camera is the scene's

SEED's shots are solved in Python and handed to the page a picture at a time. Here the shots are
in the scene, written with `marble3/camera`: `travel`, `orbit` and `pan` moves, a shot that
`follow`s the submersible, one that `track`s a Bullet body, and a last one that calls
`frameSubject` so the whole colossus fits a 9:16 picture. They sit on a `CameraTimeline`; a
`CameraRig` is sought to the scene's time each frame, so a frame is the same picture however it
was reached, and the kit's dry runs and take log the camera's place with everything else.
`docs/story.md` has the contract ("A scene that moves its own camera").

## What is authored and what is Bullet's

Authored: the submersible and its lamp, the light that runs over the gate, the sign, the eyes, silt
and snow, the camera. Bullet's, through Marble3: the marble's fall, roll and rest, and the 71
plates of crust. The marble was not timed by hand to the music: its release is a mark, and with
this chute it crosses the socket's sill on the bar the gate wakes (the dry run's log shows it).

## The engine it is built on

`scene/package.json` pins `marble3` to `vendor/marble3-0.5.0-camera-<commit>.tgz`: `npm pack` of
Marble3's `main` at the commit that merged `marble3/camera`, which no npm release carries yet. When
one does, the pin becomes that version and the tarball goes.
