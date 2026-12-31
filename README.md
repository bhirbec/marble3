# Marble3

[![CI](https://github.com/bhirbec/marble3/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/bhirbec/marble3/actions/workflows/ci.yml?query=branch%3Amain)
[![npm](https://img.shields.io/npm/v/marble3)](https://www.npmjs.com/package/marble3)
[![license](https://img.shields.io/github/license/bhirbec/marble3)](https://github.com/bhirbec/marble3/blob/main/LICENSE)

A small TypeScript 3D game engine: [Three.js](https://threejs.org) rendering,
[Bullet physics](https://github.com/bulletphysics/bullet3) in WebAssembly, an FPS player with
desktop + touch controls, voxel terrain, and a slot-based DOM HUD. A game is a function
that returns an `HTMLElement`; `disposeGame(el)` tears everything down, physics included.

**Docs, tutorials, and live examples: [marble3.dev](https://marble3.dev)**

Product-specific YouTube adapters, reusable scenes and scheduler source live in
[youtube/](youtube/README.md). Shared rendering, music, QA and delivery come from a pinned
Studio33 toolkit; rendered videos stay outside Git.

```ts
import * as THREE from 'three';
import { FPS, disposeGame } from 'marble3';
import { Player } from 'marble3/player';
import { Box } from 'marble3/object';
import { Grid } from 'marble3/terrain/grid';
import { defaultLights } from 'marble3/lights';

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 4000);
const fps = new FPS();
fps.scene.add(defaultLights());
fps.add(new Grid(100));
const crate = new Box({ position: new THREE.Vector3(0, 5, -4) });
fps.add(crate);
const player = new Player({ camera });
fps.add(player);
document.body.appendChild(fps.start(player));
```

## Install

```sh
npm install marble3      # or: yarn add marble3
```

One package: `three` and `@types/three` (0.163) install with it, and the physics — a copy of
[Bullet TS](https://www.npmjs.com/package/bullet-ts) with its WebAssembly binary — ships inside it
as `dist/bullet/` (also importable as `marble3/bullet`). Importing the engine loads the WASM
through a top-level `await`; there is no init call and no file to copy.

The package is **ESM-only and bundler-only**. Vite 8 needs no configuration; Vite 7 or older
needs:

```ts
optimizeDeps: { exclude: ['marble3'] },    // dev: keep the module next to its .wasm
build: { target: 'es2022' },               // top-level await
```

npm and yarn hoist `three`, so your own `import 'three'` resolves; with pnpm, or whenever you
list `three` yourself, add `three@0.163` so there is one copy.

### Formerly Wasmotion

Marble3 was published as `wasmotion` until 0.2.0. That package stays on npm but gets no new
releases; to move, install `marble3` and change `'wasmotion'` to `'marble3'` in your imports —
every subpath is the same. wasmotion.com no longer serves the site.

## Contracts worth knowing

- A skybox is a directory of six WebP faces: `left right up down front back`.
- Construct Three loaders **without** an explicit `LoadingManager` — the loading gate
  hooks `THREE.DefaultLoadingManager`.
- Engine DOM carries stable `data-testid`s (`crosshair`, `inventory`, `stick-left`, …) —
  a public contract for e2e suites.

## Repository layout

| Path | What |
| --- | --- |
| `src/` | the engine (published as `dist/` + `src/`); `src/bullet/` is the generated Bullet TS copy |
| `tests/unit/` | vitest, node + jsdom — what needs no WebGL: physics, entities, player and controls, cursors, terrain streaming, HUD |
| `tests/browser/` | vitest browser mode (chromium) — the `FPS`/`Game` loop and lifecycle, canvas labels, more physics and terrain |
| `website/` | VitePress docs site with live demos: the sources of marble3.dev (see [Hosting](#hosting)) |

## Contributing

Changes reach `main` through pull requests, and the `check` job of
[CI](.github/workflows/ci.yml) has to pass first. It runs these on Node 22; run them before
opening one:

```sh
npm ci                              # install; its prepare script builds dist/
npm run typecheck && npm run lint
npm test                            # unit tests

cd website
npm ci && npm run typecheck && npm run build   # the docs: API reference (typedoc), then the site
node scripts/check-reserved-paths.mjs          # no docs page at /games, /editor or /api
```

Outside CI:

```sh
npm run test:browser         # the tests that need WebGL (npx playwright install chromium once)
cd website && npm run dev    # docs at localhost:5173, once the build above has run
```

## Hosting

This repository is the open-source engine, its documentation and the sources of the website. It
builds and previews on its own, with no account, key or backend: `npm ci` here, then in `website/`
`npm ci && npm run build`, and `npm run dev` or `npm run preview` to look at it. The site depends on
the package as `"marble3": "file:.."`, so it builds against this source, never a published release.

The live [marble3.dev](https://marble3.dev), the editor at `/editor` and the published games at
`/games` are deployed by a separate, private repository, from a commit of this one that it pins: a
push here does not release the live site. The paths `/games`, `/editor` and `/api` are reserved for
that platform, so the docs may not define pages there (CI refuses a build that does).
`.github/workflows/pages.yml` still publishes `main` to GitHub Pages, a copy marble3.dev no longer
serves.

## Publishing to npm

`npm run build` copies the pinned `bullet-ts` devDependency into `src/bullet/` (gitignored, for
typecheck and tests) and `dist/bullet/` (published); `THIRD_PARTY_NOTICES.md` carries its
licenses. To release:

1. Bump `version` in `package.json` (semver; 0.x minors may break), commit, merge to `main`.
2. Check the artifact: `npm pack --dry-run` lists `dist/` (with `dist/bullet/bullet.wasm`),
   `src/` (without `src/bullet/`), the README and the licenses — nothing else.
3. `npm publish` from a clean `main` checkout, logged in as the package owner (`npm login`,
   with 2FA).
4. Tag the merge commit `v<version>` and push the tag.

The first `marble3` release has to be this manual publish: npm's trusted publishing can only be
set up on a package that already exists (npmjs.com → marble3 → Settings → Trusted publisher).

## License

MIT
