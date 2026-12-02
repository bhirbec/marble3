import { defineConfig } from 'vitest/config';

// Two projects:
//  - unit: node + jsdom. Everything that needs no WebGLRenderer, physics included: Bullet TS
//    loads its WASM under node.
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
          // The embedded Bullet TS (src/bullet) must be imported by node itself: its loader finds
          // bullet.wasm through import.meta.url, which vite-node replaces with the jsdom page's URL.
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
