# A Marble3 story: a film and the Short cut from it

A story is a Marble3 plan with a `cut`. It is made by the same `./shorts make marble3 <plan>` as a
physics Short and goes through the same mix, QA, review packet, provenance and delivery; what
differs is in `adapter/story.py` and the shared `shortkit/cine.py`. `examples/marble3story/seed/`
is the worked series: one scene, one episode, a film plan and a Short plan.

| | A physics Short | A story cut |
|---|---|---|
| Motion | all of it Bullet's | mostly authored in the scene; the scene lists what is Bullet's |
| Frame | 1080×1920 | `film` 1920×1080, `short` 1080×1920, both 60 fps |
| Length | 8 to 30 s | `film` 2 to 5 min, `short` 20 to 60 s |
| Sound | effects are the programme, music ducked under them at −27 LUFS | the score is the programme at −15 LUFS, barely ducked; a plan sets `effects_peak_db` and `music_fades: film` |
| Close | the adapter's end card | none: the brand is in the scene, the director fades out |
| Claims | "nothing is keyframed" | `authored` and `physics` as the scene's `layout()` gives them |

## The score is the clock

`scene/src/<episode>/story.json` holds the tempo of the score and every moment of the story as a bar
of it. The scene turns marks into seconds and reports them in `layout().marks_s`; the director reads
them from there, so nothing else holds a time. To change the score: put the new track's `bpm` and
`offset_s` (the time of its bar 0) in `story.json`, move the marks to its sections, name the track in
the plans, and make both cuts again. `shortkit.cine.Tempo` is the same arithmetic on the Python side.

## The scene

A Vite page on the published `marble3` package exposing `window.__scene`, as a physics scene does,
with these additions:

| Hook | For |
|---|---|
| `layout()` | must give `seconds` (the story's length), `tempo`, `marks_s`, and the two lists the claims repeat: `authored` and `physics` |
| `probe()` | one frame's facts for the director; `bodies` is how many rigid bodies Bullet is simulating |
| `setAux(aux)` | whatever the shots set beside the camera (focus, aperture, bloom, fade, shadow patch). A setting stays until a shot changes it, so a director states it in every shot |
| `blind()` | optional: draw nothing during a dry run |
| `seek(frame)`, `rest(...)` | optional, for `preview`: put the authored motion at a frame without running to it |

Authored motion should be a function of the scene's frame count, so a frame is the same however it
was reached; anything handed to Bullet happens on a frame, in a run forward. The two dry runs must
still log alike, and every picture filmed must log what the dry run logged at its step: an authored
scene is held to the same proof as a simulated one.

## The director

`director.py` beside the plans:

- `camera(log, layout, cut)` returns the cut's camera: `pos`, `look`, `fov`, `aux` and `scene_frame`
  per picture, `shots`, and `events_s` with `card` (where the closing fade starts). `shortkit.cine`
  builds it: a list of `Shot`s (bars in, bars out, a `wide` route and, for shots the Short uses, a
  `tall` one), then `solve(shots, whole(shots), "wide")` for the film and `solve(shots, takes, "tall")`
  for the Short, whose `Take`s are stretches of the same shots in story order, some at a speed above 1.
  A slow shot of a dark sky needs a move of its own, a push-in for one: the encoder flattens the first
  pictures after a cut, and QA measured one pair of #1460's film as a repeat (0.029 against its 0.03).
- `titles(cam, layout, cut)` returns overlays (`cine.Title`).
- `sounds(stem, log, layout, cam, rng)` places the sound design; `cine.when(cam, scene_s)` says where
  a moment of the scene is in the cut, or that the cut skips it.

## Speed and the Short's music

A take plays at a whole-number speed or not at all faster: at 1.5x its pictures are steps 1, 2, 1, 2
apart and the motion judders. `cine.solve` records each take's `stride`, the adapter's pacing names
any take with two, and `./shorts motion` measures cadence on the encoded picture (#1460's Short:
its 1.25x, 1.5x and 1.6x takes all read as judder). A fast action reads fast because it is fast in
the scene, not because the cut skips pictures of it.

A Short cut from the film's shots can keep the film's music under every take: its director returns
`music_edit_s`, the score's seconds under each take (with the score starting at the film's 0 they
are the takes' own times), and the Short's plan names `"edit": "cut"` for its music. The mix joins
them with 30 ms crossfades, so cutting the takes on bar lines keeps the beat. `examples/marble3story/
pursuit/` does this.

## A second cut of the same film

A plan may name an `edition` (`"edition": "v2"`): another cut in the same frame, from the same scene
and director, made into its own folder under its own scenario. The director finds it at
`layout["edition"]` in `camera`, `titles` and `sounds` (the key is absent when the plan names none),
and the run's claims record it. `examples/marble3story/seed/v2/` is one: the film's shots re-ranged
and taken again (`v2_shots`, `v2_cut`), on the same score from sixteen bars in.

## A scene that moves its own camera

A director's shots are solved in Python and handed to the page a picture at a time. A scene can
instead keep its camera: `examples/marble3story/abyss/` does, with Marble3's own camera moves
(`marble3/camera`: `travel`, `orbit`, `pan`, `frameSubject`, shots on a `CameraTimeline`, a
`CameraRig` sought to the scene's time each frame). Then:

- the scene's `layout()` gives `camera: { api, through, shots: [{ name, start, end }] }`, and its
  `probe()` logs where the camera is, so the two dry runs and the take vouch for the camera with
  everything else;
- the director's `camera()` is `shortkit.cine.scene_camera(layout)` plus `events_s`: which steps
  to film (all of them, once) and the scene's shot list, for titles, sounds and the sheets. It
  carries no position, and the capture calls no `setCamera`;
- lens settings and the closing fade are the scene's too: there is no `setAux`;
- the claims say "the camera is the scene's own" and name what `through` says.

One cut is all such a scene has: its camera is framed for one picture shape. A film and a Short cut
from it still want a director's `wide` and `tall` routes.

## Commands

```sh
./shorts marble3 preview <plan> --out <scratch>     # every shot as stills, from a dry run: framing before filming
./shorts make marble3 film.plan.json --out "$ART/Assets/film"
./shorts make marble3 short.plan.json --out "$ART/Assets/short"
./shorts collect "$ART" film=Assets/film short=Assets/short    # both mains at $ART's root, nothing else there
./shorts verify "$ART"
```

A cut's stages are keyed so that the cheap changes stay cheap. The scene is built and dry-run twice
into `Assets/scene/`, again only when a scene file changes. The take is keyed on the scene and the
camera the director solves from that dry run, so a new title or sound films nothing: `make` goes
straight to the edit. A changed shot films again without building or dry-running.

`preview` seeks the scene to each still, so nothing Bullet moves mid-story is in them; it is for
framing. The product's `capture/stills.mjs` with `"run": true` in its shot file runs the scene forward
instead, physics included, for the frames where that matters.

Each cut is filmed from the scene in its own frame: the Short is not a crop of the film's pictures
but the film's shots, at the film's moments, through the `tall` camera. Its claim is "cut from the
film's shots", and its provenance keeps the same scene and director.

## What a person still has to do

The checks measure the files. Nobody has heard the mix or watched the motion: the score was chosen
on its measured structure (`Assets/music/analysis`), and the review reads stills. Watch both cuts
with sound before anything is published; nothing here publishes.
