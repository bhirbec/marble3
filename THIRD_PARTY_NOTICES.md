# Third-party notices

The published package embeds a copy of **bullet-ts** in `dist/bullet/` — its ESM entry, type
definitions, the ammo.js Emscripten glue (`ammo.wasm.js`) and the WebAssembly binary
(`ammo.wasm.wasm`) — copied unmodified from https://github.com/bhirbec/bullet-ts at the version
pinned in this repository's `package.json` (`scripts/embed-bullet.mjs`). Three.js is not
embedded; it is an ordinary dependency.

## bullet-ts

https://github.com/bhirbec/bullet-ts — fork of https://github.com/giniedp/ammojs-typed.
MIT License; the full text is in `dist/bullet/LICENSE.md`.

> Copyright (c) 2023 Alexander Gräfenstein

## ammo.js

https://github.com/kripken/ammo.js — zlib License.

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

https://github.com/bulletphysics/bullet3 — zlib License.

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
