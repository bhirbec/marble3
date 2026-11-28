# Wasmotion

A small TypeScript 3D game engine: [Three.js](https://threejs.org) rendering,
[Bullet physics](https://github.com/bhirbec/bullet-ts) (Ammo WASM), an FPS player with
desktop + touch controls, voxel terrain, and a slot-based DOM HUD. A game is a function
that returns an `HTMLElement`; `disposeGame(el)` tears everything down, physics included.

**Docs, tutorials, and live examples: [wasmotion.com](https://wasmotion.com)**

```ts
import * as THREE from 'three';
import { FPS, disposeGame } from '@maomi/sge';
import { Player } from '@maomi/sge/player';
import { Box } from '@maomi/sge/object';
import { Grid } from '@maomi/sge/terrain/grid';
import { defaultLights } from '@maomi/sge/lights';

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
npm install github:bhirbec/wasmotion three github:bhirbec/bullet-ts#v1.2.0
```

The package keeps its pre-rename name, `@maomi/sge`, so existing imports are unchanged.
`three` and `bullet-ts` are peer dependencies — exactly one copy of each may exist
(`three` for `instanceof`, `bullet-ts` because it patches shape prototypes at load).

The package is **ESM-only and bundler-only**. Every consumer's Vite config needs:

```ts
optimizeDeps: { exclude: ['bullet-ts'] },  // keep the WASM bootstrap's ESM intact
build: { target: 'es2022' },               // top-level await
```

## Contracts worth knowing

- A skybox is a directory of six WebP faces: `left right up down front back`.
- Construct Three loaders **without** an explicit `LoadingManager` — the loading gate
  hooks `THREE.DefaultLoadingManager`.
- Engine DOM carries stable `data-testid`s (`crosshair`, `inventory`, `stick-left`, …) —
  a public contract for e2e suites.

## Repository layout

| Path | What |
| --- | --- |
| `src/` | the engine (published as `dist/` + `src/`) |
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

cd website && npm ci && npm run dev   # docs at localhost:5173 (build the package first)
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

## Publishing to npm (not yet)

The package is `"private": true` until the first real publish. The steps, in order:

1. Publish `bullet-ts` to npm (a published package must not depend on a git URL).
2. Point the `bullet-ts` peer/dev dependency at the npm version.
3. Verify/register the `@maomi` npm org.
4. Delete `"private": true`, then `npm publish` (`publishConfig.access` is already public).

`npm pack` works today and is exercised as part of release checks.

## License

MIT
