---
title: Credits and licences
---

# Credits and licences

Wasmotion is MIT licensed. These are the works the site and its examples use, and the notices
their licences ask for.

## In the engine

- **Bullet Physics** ([bulletphysics/bullet3](https://github.com/bulletphysics/bullet3)) and
  **ammo.js** ([kripken/ammo.js](https://github.com/kripken/ammo.js)), zlib licence; shipped
  through **bullet-ts** ([bhirbec/bullet-ts](https://github.com/bhirbec/bullet-ts)), a fork of
  [giniedp/ammojs-typed](https://github.com/giniedp/ammojs-typed), MIT, © 2023 Alexander
  Gräfenstein. The full texts are in the package's
  [THIRD_PARTY_NOTICES.md](https://github.com/bhirbec/wasmotion/blob/main/THIRD_PARTY_NOTICES.md).
- **three.js** ([mrdoob/three.js](https://github.com/mrdoob/three.js)), MIT, © 2010–2024 three.js
  authors.

## In the examples

Each example lists its own credits under its section on the [examples page](/examples/) and on
its play page; the works are kept in the example's own `assets/` folder and recorded in its
`credits.ts`.

- **Planet textures** in the [Solar system](/examples/#solar-system) example and behind the
  homepage: Sun, Mercury, Venus, Earth, Moon, Mars, Jupiter, Saturn and its ring, Uranus and
  Neptune, by [Solar System Scope](https://www.solarsystemscope.com/textures/), licensed under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: resized to 1024 × 512 and
  converted to WebP.
- **Milky Way sky** in the [Solar system](/examples/#solar-system) and
  [Asteroid world](/examples/#asteroid-world) examples: “The Milky Way panorama”,
  [ESO/S. Brunier](https://www.eso.org/public/images/eso0932a/), licensed under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: cut into six cube faces
  and converted to 1024 px WebP.
- **“Satellite”** by [Euan Mitchell](https://sketchfab.com/3d-models/satellite-90c8fafa35c84e3b90601dd3ac8d202f)
  and **“Voyager 1”** by [Sidharth1](https://sketchfab.com/3d-models/voyager-1-f626e0b2d37b46dab4c9433306720c4b),
  in the Solar system example, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Changed: textures resized to 512 px and converted to WebP; a simplified collision proxy derived.
- **Scenes adapted from [Maomi](https://maomi.ai)** — the Solar system, Asteroid
  world and Block world examples — the educational game Wasmotion was first written for, by the
  same author: their layout, sizes, distances and facts, and the diamond cut of its Gems 2048.
- **Block textures** in the [Block world](/examples/#block-world) example: Maomi's own, drawn by
  its `gen-block-textures` script; first-party, released here with Wasmotion under MIT. Its
  terrain panel is [lil-gui](https://lil-gui.georgealways.com) by George Michael Brower (MIT),
  shipped with three.js.
- **Everything else is drawn by code at start-up**: the diamonds and the homepage's starfields. The night skybox in the guide and the tutorial was generated for this site.

## On the site

- Built with [VitePress](https://vitepress.dev) (MIT). The logos and icons are this site's own,
  drawn as isometric cubes in `website/.vitepress/theme/art/`. No web fonts are downloaded beyond
  the Inter that VitePress bundles (SIL Open Font License 1.1).
