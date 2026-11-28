import { defineConfig } from 'vitepress';

import typedocSidebar from '../reference/typedoc-sidebar.json';

export default defineConfig({
  title: 'Wasmotion',
  description: 'Wasmotion — a small TypeScript 3D game engine on Three.js and Bullet physics.',
  // Pairs with the CloudFront function that rewrites extensionless paths to .html.
  cleanUrls: true,
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: '/logo.svg' }]],
  themeConfig: {
    logo: '/logo.svg',
    nav: [
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'Tutorial', link: '/tutorials/build-an-fps/01-world' },
      { text: 'Examples', link: '/examples/' },
      { text: 'API', link: '/reference/' },
    ],
    sidebar: {
      '/guide/': [
        {
          text: 'Guide',
          items: [
            { text: 'Getting started', link: '/guide/getting-started' },
            { text: 'Games and the loop', link: '/guide/game-loop' },
            { text: 'Entities', link: '/guide/entities' },
            { text: 'Player and controls', link: '/guide/player-and-controls' },
            { text: 'Physics', link: '/guide/physics' },
            { text: 'Voxel terrain', link: '/guide/terrain' },
            { text: 'HUD', link: '/guide/hud' },
            { text: 'Interaction', link: '/guide/interaction' },
            { text: 'Skybox and lights', link: '/guide/environment' },
            { text: 'Loading and assets', link: '/guide/loading-and-assets' },
            { text: 'Mobile', link: '/guide/mobile' },
          ],
        },
      ],
      '/tutorials/': [
        {
          text: 'Build an FPS',
          items: [
            { text: '1. A world', link: '/tutorials/build-an-fps/01-world' },
            { text: '2. A player', link: '/tutorials/build-an-fps/02-player' },
            { text: '3. Things to touch', link: '/tutorials/build-an-fps/03-physics' },
            { text: '4. Score and HUD', link: '/tutorials/build-an-fps/04-hud' },
          ],
        },
      ],
      '/examples/': [
        {
          text: 'Examples',
          items: [
            { text: 'Overview', link: '/examples/' },
            { text: 'Physics playground', link: '/examples/physics-playground' },
            { text: 'Voxel world', link: '/examples/voxel-world' },
            { text: 'Fractal garden', link: '/examples/fractal-garden' },
            { text: 'Board scene', link: '/examples/board-scene' },
          ],
        },
      ],
      '/reference/': typedocSidebar,
    },
    search: { provider: 'local' },
    socialLinks: [{ icon: 'github', link: 'https://github.com/bhirbec/wasmotion' }],
    footer: { message: 'MIT licensed.' },
  },
  vite: {
    // The two settings every Wasmotion consumer needs (see the getting-started guide), plus the
    // engine itself: as a symlinked file: dep it must stay out of prebundling so its own
    // bullet-ts import resolves as real ESM.
    optimizeDeps: { exclude: ['bullet-ts', '@maomi/sge'] },
    build: { target: 'es2022' },
    server: { fs: { allow: ['..', '../..'] } },
  },
});
