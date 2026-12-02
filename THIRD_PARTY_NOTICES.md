# Third-party notices

The published package embeds a copy of **Bullet TS** in `dist/bullet/` — its ESM entry, type
definitions, the Emscripten loader (`bullet.js`), the WebAssembly binary (`bullet.wasm`) and the
build manifest that names the Bullet commit it was compiled from — copied unmodified from the
`bullet-ts` package pinned in this repository's `package.json` (`scripts/embed-bullet.mjs`).
The licence texts below are also in `dist/bullet/licenses/`. Three.js is not embedded; it is an
ordinary dependency.

## Bullet TS

https://github.com/bhirbec/bulletts — MIT License; the full text is in `dist/bullet/LICENSE`.

> Copyright (c) 2026 Benoit Hirbec

Its bindings are adapted from ammo.js and its entry generation from ammo-ts
(https://github.com/bhirbec/ammo-ts, a fork of https://github.com/giniedp/ammojs-typed, MIT
License, `dist/bullet/licenses/ammo-ts-LICENSE.md`):

> Copyright (c) 2023 Alexander Gräfenstein

## ammo.js

https://github.com/kripken/ammo.js — zlib License. No ammo.js binary is embedded: Bullet TS's binding
definition and build files are altered versions of ammo.js's.

```
Copyright (c) 2011 ammo.js contributors

This software is provided 'as-is', without any express or implied
warranty.  In no event will the authors be held liable for any damages
arising from the use of this software.

Permission is granted to anyone to use this software for any purpose,
including commercial applications, and to alter it and redistribute it
freely, subject to the following restrictions:

1. The origin of this software must not be misrepresented; you must not
   claim that you wrote the original software. If you use this software
   in a product, an acknowledgment in the product documentation would be
   appreciated but is not required.
2. Altered source versions must be plainly marked as such, and must not be
   misrepresented as being the original software.
3. This notice may not be removed or altered from any source distribution.
```

## Bullet Physics

https://github.com/bulletphysics/bullet3 — zlib License. `bullet.wasm` is Bullet 3.25 compiled, an altered
version: Bullet TS's two patches add five small methods its bindings need.

```
Bullet Continuous Collision Detection and Physics Library
http://bulletphysics.org

This software is provided 'as-is', without any express or implied warranty.
In no event will the authors be held liable for any damages arising from the use of this software.
Permission is granted to anyone to use this software for any purpose,
including commercial applications, and to alter it and redistribute it freely,
subject to the following restrictions:

1. The origin of this software must not be misrepresented; you must not claim that you wrote the original software. If you use this software in a product, an acknowledgment in the product documentation would be appreciated but is not required.
2. Altered source versions must be plainly marked as such, and must not be misrepresented as being the original software.
3. This notice may not be removed or altered from any source distribution.
```
