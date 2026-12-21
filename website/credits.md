---
description: "Credits and licences for Marble3: Bullet physics and three.js in the engine, the textures and models in the examples, and the typefaces on this site."
title: Credits and licences
---

# Credits and licences

Marble3 is MIT licensed. These are the works the site and its examples use, and the notices
their licences ask for.

## In the engine

- **Bullet Physics** ([bulletphysics/bullet3](https://github.com/bulletphysics/bullet3)), zlib licence,
  compiled to WebAssembly by **Bullet TS** ([bullet-ts on npm](https://www.npmjs.com/package/bullet-ts)), MIT.
  It is built with **Emscripten** ([emscripten.org](https://emscripten.org)), MIT, whose runtime
  and system libraries are part of the binary: musl (MIT) and LLVM's C++ runtime (Apache-2.0 with
  LLVM exceptions). The full texts are in the package: see its
  [THIRD_PARTY_NOTICES.md](https://github.com/bhirbec/marble3/blob/main/THIRD_PARTY_NOTICES.md).
- **three.js** ([mrdoob/three.js](https://github.com/mrdoob/three.js)), MIT, © 2010–2024 three.js
  authors.

## In the examples

Each example's **Credits** button, at the bottom right of its preview and of its play page, lists
its own; the works are kept in the example's own `assets/` folder and recorded in its `credits.ts`.
The Milky Way's credit also stays on screen beside the sky, as ESO asks.

- **Planet textures** in the [Solar system](/examples/#solar-system) example: Sun, Mercury, Venus, Earth, Moon, Mars, Jupiter, Saturn and its ring, Uranus and
  Neptune, by [Solar System Scope](https://www.solarsystemscope.com/textures/), licensed under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: resized to 1024 × 512 and
  converted to WebP.
- **Milky Way sky** in the [Solar system](/examples/#solar-system),
  [Asteroid world](/examples/#asteroid-world) and [Asteroid mining](/examples/#asteroid-mining)
  examples and behind the homepage: “The Milky Way panorama”,
  [ESO/S. Brunier](https://www.eso.org/public/images/eso0932a/), licensed under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: cut into six cube faces
  and converted to 1024 px WebP.
- **“Satellite”** by [Euan Mitchell](https://sketchfab.com/3d-models/satellite-90c8fafa35c84e3b90601dd3ac8d202f)
  and **“Voyager 1”** by [Sidharth1](https://sketchfab.com/3d-models/voyager-1-f626e0b2d37b46dab4c9433306720c4b),
  in the Solar system example, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Changed: textures resized to 512 px and converted to WebP; a simplified collision proxy derived.
- **Block textures** in the [Voxel world](/examples/#voxel-world) example: drawn by the Marble3
  author with a script, released with Marble3 under MIT. Its terrain panel is [lil-gui](https://lil-gui.georgealways.com) by George Michael Brower (MIT),
  shipped with [three.js](https://threejs.org).
- **“Cyberpunk Gun / Carbon 2185”** by [urbanmasque](https://sketchfab.com/3d-models/cyberpunk-gun-carbon-2185-899b0efda82b4ed88ee86ec3df780894),
  **“Rockets Gun”** by [Likeness3d](https://sketchfab.com/3d-models/rockets-gun-fc788bd6da37478ba84a1209bb15cf0a)
  and **“Sci-fi Gun”** by [Harry_L](https://sketchfab.com/3d-models/sci-fi-gun-53b158b0d5a54b4491b09d1fb3058e29),
  in the [Quick FPS](/examples/#quick-fps) example and the tutorial, licensed under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: packed as one GLB each,
  textures resized to 1024 px WebP, geometry Draco-compressed; the Rockets Gun's materials
  converted to metal/roughness. They are decoded by Google's
  [Draco](https://github.com/google/draco) decoder, shipped with [three.js](https://threejs.org),
  [Apache 2.0](https://github.com/google/draco/blob/main/LICENSE). Its floor tile is the
  Marble3 author's, under MIT.
- **Everything else is drawn by code at start-up**: the diamonds, the Quick FPS sunset ([three.js](https://threejs.org)'s sky shader) and the homepage's scene. The night skybox in the guide was generated for this site.

## Inspiration

- The [Quick FPS](/examples/#quick-fps) example and the [Build an FPS](/tutorials/build-an-fps/)
  tutorial are inspired by SimonDev's video
  [I Tried Making an FPS Game in JavaScript](https://www.youtube.com/watch?v=3DMZETkPieI).

## On the site

- Built with [VitePress](https://vitepress.dev) (MIT). The logo is this site's own, drawn in `website/.vitepress/theme/art/`.
- **Typefaces**, each under the
  [SIL Open Font License 1.1](https://openfontlicense.org) and bundled from
  [Fontsource](https://fontsource.org):
  [Unbounded](https://github.com/googlefonts/unbounded) (© 2022 The Unbounded Project Authors),
  [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) (© 2020 The JetBrains Mono Project Authors),
  [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) (© 2022 The Bricolage Grotesque Project Authors),
  [Jost](https://github.com/indestructible-type/Jost) (© 2020 The Jost Project Authors),
  [Silkscreen](https://github.com/googlefonts/silkscreen) (© 2001 The Silkscreen Project Authors) and
  [Pixelify Sans](https://github.com/eifetx/Pixelify-Sans) (© 2021 The Pixelify Sans Project Authors).
  The text face is the Inter that VitePress bundles, under the same licence.
