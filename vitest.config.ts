import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

// The projects:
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
        // The site's examples that can run without a renderer: they import the engine as `marble3`.
        resolve: {
          alias: [
            { find: /^marble3\/(.*)$/, replacement: fileURLToPath(new URL('./src/$1', import.meta.url)) },
            { find: /^marble3$/, replacement: fileURLToPath(new URL('./src/index.ts', import.meta.url)) },
          ],
        },
        test: {
          name: 'demos',
          environment: 'jsdom',
          include: ['website/demos/**/*.test.ts', 'website/.vitepress/theme/**/*.test.ts'],
          server: { deps: { external: [/\/src\/bullet\//] } },
        },
      },
      {
        // The room's page (room/web): how it replays the server's snapshots. It imports the engine as `marble3`.
        resolve: {
          alias: [
            { find: /^marble3\/(.*)$/, replacement: fileURLToPath(new URL('./src/$1', import.meta.url)) },
            { find: /^marble3$/, replacement: fileURLToPath(new URL('./src/index.ts', import.meta.url)) },
          ],
        },
        test: {
          name: 'room',
          environment: 'jsdom',
          include: ['room/web/src/**/*.test.ts'],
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
