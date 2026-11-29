# Wasmotion

A small TypeScript 3D game engine: [Three.js](https://threejs.org) rendering,
[Bullet physics](https://github.com/bulletphysics/bullet3) in WebAssembly, an FPS player with
desktop + touch controls, voxel terrain, and a slot-based DOM HUD. A game is a function
that returns an `HTMLElement`; `disposeGame(el)` tears everything down, physics included.

**Docs, tutorials, and live examples: [wasmotion.com](https://wasmotion.com)**

```ts
import * as THREE from 'three';
import { FPS, disposeGame } from 'wasmotion';
import { Player } from 'wasmotion/player';
import { Box } from 'wasmotion/object';
import { Grid } from 'wasmotion/terrain/grid';
import { defaultLights } from 'wasmotion/lights';

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 4000);
const fps = new FPS();
fps.scene.add(defaultLights());
fps.add(new Grid(100));
const crate = new Box();
crate.position = new THREE.Vector3(0, 5, -4);
fps.add(crate);
const player = new Player({ camera });
fps.add(player);
document.body.appendChild(fps.start(player));
```

## Install

```sh
npm install wasmotion        # or: yarn add wasmotion
```

One package: `three` and `@types/three` (0.163) install with it, and the physics — a copy of
[bullet-ts](https://github.com/bhirbec/bullet-ts) with its WebAssembly binary — ships inside it
as `dist/bullet/` (also importable as `wasmotion/bullet`). Importing the engine loads the WASM
through a top-level `await`; there is no init call and no file to copy.

The package is **ESM-only and bundler-only**. Vite 8 needs no configuration; Vite 7 or older
needs:

```ts
optimizeDeps: { exclude: ['wasmotion'] },  // dev: keep the module next to its .wasm
build: { target: 'es2022' },               // top-level await
```

npm and yarn hoist `three`, so your own `import 'three'` resolves; with pnpm, or whenever you
list `three` yourself, add `three@0.163` so there is one copy.

### Migrating from `@maomi/sge`

Same API, new name: drop `@maomi/sge` and `bullet-ts`, install `wasmotion`, rename imports
`@maomi/sge[/x]` → `wasmotion[/x]` and `bullet-ts` → `wasmotion/bullet`, and change
`optimizeDeps.exclude` to `['wasmotion']`.

## Contracts worth knowing

- A skybox is a directory of six WebP faces: `left right up down front back`.
- Construct Three loaders **without** an explicit `LoadingManager` — the loading gate
  hooks `THREE.DefaultLoadingManager`.
- Engine DOM carries stable `data-testid`s (`crosshair`, `inventory`, `stick-left`, …) —
  a public contract for e2e suites.

## Repository layout

| Path | What |
| --- | --- |
| `src/` | the engine (published as `dist/` + `src/`); `src/bullet/` is the generated bullet-ts copy |
| `tests/unit/` | vitest + jsdom — HUD, inventory, loading gate, styles |
| `tests/browser/` | vitest browser mode (chromium) — physics, entities, terrain, lifecycle |
| `website/` | VitePress docs site with live demos, deployed to GitHub Pages at wasmotion.com |
| `aws/` | CDK: S3 + CloudFront + Route53 for the legacy copy at sge.maomi.ai |

## Development

```sh
npm ci && npm run build      # tsc → dist/
npm test                     # unit project
npm run test:browser         # browser project (npx playwright install chromium once)
npm run typecheck && npm run lint

cd website && npm ci && npm run docs:api && npm run dev   # docs at localhost:5173 (build the package first)
```

## Deploying the website

Every push to `main` runs `.github/workflows/pages.yml`, which builds the package and the site
and publishes `website/.vitepress/dist` to GitHub Pages. The custom domain is the apex
`wasmotion.com` (GoDaddy DNS: the four GitHub Pages `A`/`AAAA` records on `@`, `www` a CNAME to
`bhirbec.github.io`); GitHub redirects `www` and `bhirbec.github.io/wasmotion` to it.

The older copy at sge.maomi.ai is still the CDK stack in `aws/`:

```sh
cd aws && npm ci && npx cdk deploy sge-website   # once, creates S3+CloudFront+DNS
./scripts/deploy                                 # build package + site, sync, invalidate
```

## Publishing to npm

`npm run build` copies the pinned `bullet-ts` devDependency into `src/bullet/` (gitignored, for
typecheck and tests) and `dist/bullet/` (published); `THIRD_PARTY_NOTICES.md` carries its
licenses. To release:

1. Bump `version` in `package.json` (semver; 0.x minors may break), commit, merge to `main`.
2. Check the artifact: `npm pack --dry-run` lists `dist/` (with `dist/bullet/ammo.wasm.wasm`),
   `src/` (without `src/bullet/`), the README and the licenses — nothing else.
3. `npm publish` from a clean `main` checkout, logged in as the package owner (`npm login`,
   with 2FA).

## License

MIT
