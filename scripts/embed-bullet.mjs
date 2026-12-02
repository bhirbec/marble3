#!/usr/bin/env node
// Copies the Bullet TS runtime (ESM entry, types, Emscripten loader, WebAssembly, build manifest
// and licences) into each directory given, verbatim: `src/bullet` for typecheck/tests, `dist/bullet`
// for the published package. The pinned devDependency is the only copy Marble3 ships.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const FILES = ['index.js', 'index.d.ts', 'bullet.js', 'bullet.d.ts', 'bullet.wasm', 'build-manifest.json', 'api-coverage.json'];

const require = createRequire(import.meta.url);
const root = dirname(require.resolve('bullet-ts/package.json'));
const manifest = require('bullet-ts/build-manifest.json');

const targets = process.argv.slice(2);
if (targets.length === 0) {
  console.error('usage: embed-bullet.mjs <dir>...');
  process.exit(1);
}
for (const dir of targets) {
  // Emptied first: a licence file the package no longer ships must not survive from the last copy.
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const f of FILES) cpSync(join(root, 'dist', f), join(dir, f));
  for (const f of ['LICENSE', 'THIRD_PARTY_NOTICES.md', 'licenses']) cpSync(join(root, f), join(dir, f), { recursive: true });
  console.log(`bullet-ts ${manifest.package.version} (Bullet ${manifest.bullet.version}, wasm ${manifest.outputs['bullet.wasm'].sha256.slice(0, 12)}) → ${dir}`);
}
