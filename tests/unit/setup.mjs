import { createRequire } from 'node:module';

// The Emscripten glue in src/bullet takes its node path through `require` and `__dirname`, which
// an ES module does not have; without them importing the physics throws before any test runs.
Object.assign(globalThis, { require: createRequire(import.meta.url), __dirname: import.meta.dirname });
