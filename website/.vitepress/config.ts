import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { defineConfig } from 'vitepress';

import typedocSidebar from '../reference/typedoc-sidebar.json';
import { MOVED } from '../tutorials/build-an-fps/[moved].paths';
import { ARTS, DEFAULT_ART } from './theme/art/ids';
import { RENAMED } from './theme/gallery/entries';
import { referenceDescription } from './reference-description';

const SITE = 'https://marble3.dev';
/** The channel's handle, as YouTube gives it for the films (oEmbed author_url). */
export const YOUTUBE_CHANNEL = 'https://www.youtube.com/@Marble3-Game-Engine';
// Sets <html data-art>, and the tab's icon to match, before first paint. A style saved by the
// picker the site used to show is not read: a returning visitor gets the site's style too.
const artScript = `(()=>{const ids=${JSON.stringify(ARTS.map((a) => a.id))};const q=new URLSearchParams(location.search).get('art');const a=ids.includes(q)?q:'${DEFAULT_ART}';document.documentElement.dataset.art=a;document.querySelector('link[rel="icon"]').href='/brand/'+a+'.svg'})()`;

const description =
  'Marble3 is a lightweight 3D game engine for small web games: TypeScript on Three.js, with Bullet physics compiled to WebAssembly.';


type Head = [string, Record<string, string>, string?][];

/* The homepage's first 3D frame needs four chunks the page itself only asks for once it has
   hydrated: fetch them alongside it. Which scene is the visitor's saved style, known only in the
   browser, so a script adds that one. VitePress hands transformHead no chunk names, so a plugin
   notes them as the client bundle is written. */
const HERO_CHUNKS = ['core', 'kit', 'three.module', ...ARTS.map((a) => a.id)];
const heroChunks: Record<string, string> = {};
const noteHeroChunks = {
  name: 'm3-hero-chunks',
  generateBundle(options: { dir?: string }, bundle: Record<string, { type: string; name?: string; fileName: string }>) {
    if (options.dir?.includes('.temp')) return; // the server bundle
    for (const chunk of Object.values(bundle)) {
      if (chunk.type === 'chunk' && chunk.name && HERO_CHUNKS.includes(chunk.name)) heroChunks[chunk.name] = `/${chunk.fileName}`;
    }
  },
};
const heroPreloads = (): Head => {
  const scenes = Object.fromEntries(ARTS.map((a) => [a.id, heroChunks[a.id]]));
  return [
    ...['core', 'kit', 'three.module'].flatMap((name): Head => (heroChunks[name] ? [['link', { rel: 'modulepreload', href: heroChunks[name] }]] : [])),
    ['script', {}, `(()=>{const s=${JSON.stringify(scenes)}[document.documentElement.dataset.art];if(s){const l=document.createElement('link');l.rel='modulepreload';l.href=s;document.head.append(l)}})()`],
  ];
};

// Tells search engines the site's name (developers.google.com/search/docs/appearance/site-names).
const siteJsonLd: Head = [['script', { type: 'application/ld+json' }, JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Marble3', url: `${SITE}/` })]];

type Page = { relativePath: string; title: string; description: string; frontmatter: Record<string, unknown>; params?: Record<string, string> };

const pageLinks = (pageData: Page): Head => {
  const moved = pageData.params?.movedTo;
  if (moved) {
    return [
      ['meta', { 'http-equiv': 'refresh', content: `0; url=${moved}` }],
      ['meta', { name: 'robots', content: 'noindex' }],
      ['link', { rel: 'canonical', href: `${SITE}${moved}` }],
    ];
  }
  const path = pageData.relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '');
  const url = `${SITE}/${path}`;
  return [
    ['link', { rel: 'canonical', href: url }],
    ['meta', { property: 'og:url', content: url }],
    ['meta', { property: 'og:title', content: !pageData.title ? 'Marble3' : pageData.frontmatter.titleTemplate === false ? pageData.title : `${pageData.title} | Marble3` }],
    ['meta', { property: 'og:description', content: pageData.description || description }],
  ];
};

export default defineConfig({
  title: 'Marble3',
  description,
  // Dark unless the visitor's browser has a saved choice (the toggle keeps writing it).
  appearance: 'dark',
  // GitHub Pages serves /guide/x from guide/x.html.
  cleanUrls: true,
  // demos/README.md documents the example contract for contributors, on GitHub; /examples/ is the page.
  srcExclude: ['demos/**'],
  // Old one-page-per-example URLs, renamed play pages and renamed chapters only redirect now.
  sitemap: {
    hostname: SITE,
    transformItems: (items) =>
      items.filter((i) => !i.url.startsWith('404') && !/^examples\/.+/.test(i.url) && !Object.keys(RENAMED).some((id) => i.url === `play/${id}`) && !Object.keys(MOVED).some((id) => i.url === `tutorials/build-an-fps/${id}`)),
  },
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `/brand/${DEFAULT_ART}.svg` }],
    ['script', {}, artScript],
    ['link', { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' }],
    ['meta', { name: 'theme-color', content: '#0c0a1c' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'Marble3' }],
    ['meta', { property: 'og:image', content: `${SITE}/og.png` }],
    ['meta', { property: 'og:image:alt', content: 'Marble3 in pixel lettering beside a pixel marble: small 3D games for the web' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
  ],
  // Play pages (play/[id].md) have no heading to take a title from.
  transformPageData(pageData, { siteConfig }) {
    if (pageData.params?.title) pageData.title = `Play ${pageData.params.title}`;
    if (pageData.params?.about) pageData.description = pageData.params.about;
    if (pageData.relativePath.startsWith('reference/') && !pageData.description) {
      const md = readFileSync(join(siteConfig.srcDir, pageData.relativePath), 'utf8');
      pageData.description = referenceDescription(pageData.relativePath, md) ?? '';
    }
  },
  transformHead({ pageData }) {
    if (pageData.relativePath === '404.md') return [];
    return [...(pageData.relativePath === 'index.md' ? [...heroPreloads(), ...siteJsonLd] : []), ...pageLinks(pageData)];
  },
  themeConfig: {
    siteTitle: '<span class="m3-word">Marble</span><span class="m3-num">3</span>',
    nav: [
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'Tutorial', link: '/tutorials/build-an-fps/', activeMatch: '^/tutorials/' },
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
            { text: 'Remote physics', link: '/guide/remote-physics' },
            { text: 'Voxel terrain', link: '/guide/terrain' },
            { text: 'HUD', link: '/guide/hud' },
            { text: 'Interaction', link: '/guide/interaction' },
            { text: 'Skybox and lights', link: '/guide/environment' },
            { text: 'Camera moves', link: '/guide/camera' },
            { text: 'Loading and assets', link: '/guide/loading-and-assets' },
            { text: 'Mobile', link: '/guide/mobile' },
          ],
        },
      ],
      '/tutorials/': [
        {
          text: 'Build an FPS',
          items: [
            { text: 'Introduction: Play Quick FPS', link: '/tutorials/build-an-fps/' },
            { text: '1. Build the arena', link: '/tutorials/build-an-fps/01-world' },
            { text: '2. Add the player', link: '/tutorials/build-an-fps/02-player' },
            { text: '3. Spawn an enemy', link: '/tutorials/build-an-fps/03-enemy' },
            { text: '4. Shoot and detect hits', link: '/tutorials/build-an-fps/04-shooting' },
            { text: '5. Show enemy health', link: '/tutorials/build-an-fps/05-enemy-health' },
            { text: '6. Spawn waves', link: '/tutorials/build-an-fps/06-waves' },
            { text: '7. Finish the game loop', link: '/tutorials/build-an-fps/07-game-loop' },
          ],
        },
      ],
      '/examples/': [
        {
          text: 'Examples',
          link: '/examples/',
          items: [
            { text: 'Asteroid mining', link: '/examples/#asteroid-mining' },
            { text: 'Voxel world', link: '/examples/#voxel-world' },
            { text: 'Solar system', link: '/examples/#solar-system' },
            { text: 'Asteroid world', link: '/examples/#asteroid-world' },
            { text: 'Quick FPS', link: '/examples/#quick-fps' },
            { text: 'Board scene', link: '/examples/#board-scene' },
            { text: 'Crate field', link: '/examples/#crate-field' },
          ],
        },
      ],
      '/reference/': typedocSidebar,
    },
    search: { provider: 'local' },
    socialLinks: [
      { icon: 'github', link: 'https://github.com/bhirbec/marble3' },
      { icon: 'youtube', link: YOUTUBE_CHANNEL, ariaLabel: 'Marble3 on YouTube' },
    ],
    footer: {
      message:
        'MIT licensed. Physics by <a href="https://github.com/bulletphysics/bullet3" target="_blank" rel="noreferrer">Bullet</a> via <a href="https://www.npmjs.com/package/bullet-ts" target="_blank" rel="noreferrer">Bullet TS</a>. <a href="/credits">Credits and licences</a>',
    },
  },
  vite: {
    plugins: [noteHeroChunks],
    // VitePress runs Vite 5: the two settings the getting-started guide gives for Vite 7 or older.
    optimizeDeps: { exclude: ['marble3'] },
    build: { target: 'es2022' },
    server: { fs: { allow: ['..', '../..'] } },
    // The linked package (file:..) would otherwise bring its own copy of three, and the SEED film's
    // world (../youtube), which asteroid-mining imports, would look for marble3 where none is installed.
    resolve: { dedupe: ['three', 'marble3'] },
  },
});
