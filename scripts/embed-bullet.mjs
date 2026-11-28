#!/usr/bin/env node
// Copies the bullet-ts runtime (ESM entry, types, Emscripten glue, WASM) into each directory
// given, verbatim: `src/bullet` for typecheck/tests, `dist/bullet` for the published package.
// bullet-ts stays its own project; this pinned devDependency is the only copy Wasmotion ships.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FILES = ['index.js', 'index.d.ts', 'ammo.d.ts', 'ammo.wasm.js', 'ammo.wasm.wasm'];

// bullet-ts exports no ./package.json, so it is found on disk rather than through require.resolve.
const root = fileURLToPath(new URL('../node_modules/bullet-ts/', import.meta.url));
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const targets = process.argv.slice(2);
if (targets.length === 0) {
  console.error('usage: embed-bullet.mjs <dir>...');
  process.exit(1);
}
for (const dir of targets) {
  mkdirSync(dir, { recursive: true });
  for (const f of FILES) copyFileSync(join(root, 'ammo', f), join(dir, f));
  copyFileSync(join(root, 'LICENSE.md'), join(dir, 'LICENSE.md'));
  console.log(`bullet-ts ${version} → ${dir}`);
}
