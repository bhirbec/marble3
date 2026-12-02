# Third-party notices

The published package embeds a copy of **Bullet TS** in `dist/bullet/` — its ESM entry, type
definitions, the Emscripten loader (`bullet.js`), the WebAssembly binary (`bullet.wasm`) and the
build manifest that names the Bullet commit it was compiled from — copied unmodified from the
`bullet-ts` package pinned in this repository's `package.json` (`scripts/embed-bullet.mjs`).
The licence texts below are also in `dist/bullet/licenses/`. Three.js is not embedded; it is an
ordinary dependency.

## Bullet TS

https://github.com/bhirbec/bullet-ts — MIT License; the full text is in `dist/bullet/LICENSE`.

> Copyright (c) 2026 Benoit Hirbec

`dist/bullet/THIRD_PARTY_NOTICES.md` is Bullet TS's own account of what its files contain.

## ammo.js and ammo-ts

Bullet TS began as a rebuild of ammo.js (https://github.com/kripken/ammo.js, zlib License), used
through ammo-ts (https://github.com/bhirbec/ammo-ts), a fork of ammojs-typed
(https://github.com/giniedp/ammojs-typed, MIT License). The release embedded here, 0.2.0, has
replaced every file adapted from them, but not as a clean-room exercise, so it keeps both
projects' licence texts as attribution: `dist/bullet/licenses/ammo.js-LICENSE.txt` and
`ammo.js-AUTHORS.txt`, and `dist/bullet/licenses/ammo-ts-LICENSE.md`.

> Copyright (c) 2011 ammo.js contributors
>
> Copyright (c) 2023 Alexander Gräfenstein

## Emscripten and the libraries it links

https://emscripten.org — MIT License or University of Illinois/NCSA License, in
`dist/bullet/licenses/emscripten-LICENSE.txt`.

> Copyright (c) 2010-2014 Emscripten authors

`bullet.js` is written by Emscripten and holds its runtime support code. `bullet.wasm` also holds
what Emscripten linked from its system libraries: musl (MIT License, `musl-COPYRIGHT.txt`, ©
2005-2020 Rich Felker, et al.), LLVM's libc++, libc++abi and compiler-rt (Apache License 2.0 with
LLVM Exceptions, `llvm-*-LICENSE.txt`) and Doug Lea's allocator (public domain).

## Bullet Physics

https://github.com/bulletphysics/bullet3 — zlib License. `bullet.wasm` is Bullet 3.25 compiled, unmodified;
the bindings and declarations are generated from its headers.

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
