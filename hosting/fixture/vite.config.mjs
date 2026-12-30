// `hosting/fixture/build`: a game as the publisher receives one, a directory with index.html and
// relative URLs. It resolves marble3 from the website's install, and one copy of three for both.
import { fileURLToPath } from 'node:url';

const website = (p) => fileURLToPath(new URL(`../../website/node_modules/${p}`, import.meta.url));

export default {
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  resolve: { alias: [{ find: /^three$/, replacement: website('three/build/three.module.js') }] },
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022' },
};
