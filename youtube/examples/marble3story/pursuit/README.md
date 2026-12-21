# PURSUIT: a Marble3 story

A small skiff is caught over the dunes of Kessara by a gunship ten times its size, dives into a
canyon, threads it, hides in a cave, bursts out, brings a stone bridge down between them and climbs
away under the ringed giant in the sky. One scene, one director, two plans: the film (16:9) and the
Short cut from its shots (9:16). `docs/story.md` is how a story is made.

```text
scene/                 the Vite project, on the published marble3 package
  src/world/           the world: route, terrain (sand and rock), sky, ships, gantry, effects, look
  src/story/           the chase: story.json (every moment in bars), course (where and how fast),
                       flight (both ships' paths and attitude, the fire), chase (the scene at a frame)
director.py            the shots, the Short's cut and its music edit, titles, sound
film.plan.json         the film
short.plan.json        the Short
```

## The world's rules

- **Sand is soft, everything solid is blocks.** The dunes are one smooth lit mesh with wind ripples
  in their shading, faded out before they can shimmer; the canyon's walls, the cave, the fin with its
  window, the boulders and the bridge are voxels of 1.5, 2 to 4 and 2 m, the crystals 0.3 to 0.65 m,
  the skiff 8 cm with a 3.5 cm livery, the hunter 50 cm with 1 m armour plates and 25 cm guns.
- **Two colours are Marble3's own.** Pink (`#ff3d8b`) and cyan (`#3de0ff`) are the skiff, its trails,
  the cave's crystals and the gantry's type. The hunter is gunmetal and ember; nothing else glows.
- **The sky is far.** The ringed giant is drawn in the sky's shader at infinity, lit by the same sun
  as the ground and sunk into the haze near the horizon: it keeps its direction however far the
  camera flies.
- **The brand is furniture.** `MARBLE3.DEV` is on both flanks of the skiff and, with `3D GAME
  ENGINE` and the marble, on the beacon gantry across the canyon's mouth that the skiff dives under.
  No end card.
- **What moves how.** Both ships fly authored paths (functions of time along a route; their attitude
  is the bank a pilot would feel: gravity plus the turn, so the loop goes over inverted by itself).
  The fire, sand, dust, chips and trails are closed forms of time. Bullet has the rocks two shots
  knock off the rim and the bridge the last shot brings down. `layout()` lists both, and so does
  every run's provenance.

## The score is the clock

Kevin MacLeod's "Furious Freak" (CC BY 4.0), measured, not heard: 127 BPM, beats from −0.0203 s.

| Bars | Score | Story |
|---|---|---|
| 0–16 | thin intro | the dune sea, the skiff low and fast, its name on its flank, the planet |
| 16–23.75 | build | a shadow over the skiff; the hunter comes down out of the sun; its guns charge |
| 23.75 | one beat of silence | the skiff, close |
| 24–56 | drop | the ambush; the jinks; the dive under the gantry into the canyon; the knife edge through the slot; the roll through the window; rocks off the rim; the loop that makes the hunter overshoot; the cave's mouth |
| 56–63.75 | breakdown | the cave: dark, the headlight, the crystals; light ahead |
| 63.75 | silence | — |
| 64–96 | second drop | out of the cave in a roll; the hunter back; under the bridge; the bridge comes down; out over the dunes; the boost and a roll; the climb; the hunter, lost, turning away |
| 96–97 | the track's last bar, falling away | round the skiff as it climbs towards the rings |

The Short is nineteen stretches of the same shots at their own speed, 37.8 s: the guns charge, the
ambush lands on the drop at 2.8 s, then the gantry over the canyon's mouth, the window, the loop,
the cave on the breakdown, the burst on the second drop, the bridge, the boost and the track's own
ending. Its music is the film's score at each take's moments (`music_edit_s`), so every hit is where
the film has it.

## Making it

```sh
./shorts --product-root youtube marble3 preview youtube/examples/marble3story/pursuit/film.plan.json --out SCRATCH
./shorts --product-root youtube make marble3 youtube/examples/marble3story/pursuit/film.plan.json --out "$ART/Assets/film"
./shorts --product-root youtube make marble3 youtube/examples/marble3story/pursuit/short.plan.json --out "$ART/Assets/short"
./shorts motion "$ART/Assets/short"     # cadence and cuts on the encoded picture
```

Everything in the scene is drawn by its own code; there are no image, model or sound files.
