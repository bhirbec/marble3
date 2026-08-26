import { defineConfig } from 'vitest/config';

// Two projects:
//  - unit: node + jsdom. bullet-ts loads its WASM fine under node (Emscripten's node path),
//    so plain physics can be tested here too. Everything except a real WebGLRenderer.
//  - browser: real chromium via playwright, for the code paths that construct a
//    WebGLRenderer (BaseGame/Game/FPS) — jsdom has no WebGL context.
export default defineConfig({
  test: {
    // Keep bullet-ts out of vite-node's transform pipeline: its patched Emscripten glue
    // (createRequire + top-level await) only loads when node imports the package natively.
    server: { deps: { external: [/bullet-ts/] } },
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'jsdom',
          include: ['tests/unit/**/*.test.ts'],
        },
      },
      {
        // bullet-ts must stay out of dep prebundling so its top-level await and
        // `new URL('./ammo.wasm.wasm', import.meta.url)` survive — the same rule every
        // consumer's vite config needs.
        optimizeDeps: { exclude: ['bullet-ts'] },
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
