import { defineConfig } from 'vitest/config';

// Two projects:
//  - unit: node + jsdom. Everything that needs no WebGLRenderer, physics included: bullet-ts
//    loads its WASM under node once tests/unit/setup.mjs has run.
//  - browser: real chromium via playwright, for the code paths that construct a
//    WebGLRenderer (BaseGame/Game/FPS) — jsdom has no WebGL context.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'jsdom',
          include: ['tests/unit/**/*.test.ts'],
          setupFiles: ['tests/unit/setup.mjs'],
          // The embedded bullet-ts (src/bullet) must be imported by node itself: vite-node's module
          // wrapper defines `module`, which sends the Emscripten glue down its CommonJS export path.
          server: { deps: { external: [/\/src\/bullet\//] } },
        },
      },
      {
        test: {
          name: 'browser',
          include: ['tests/browser/**/*.test.ts'],
          browser: {
            enabled: true,
            provider: 'playwright',
            headless: true,
            screenshotFailures: false,
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
