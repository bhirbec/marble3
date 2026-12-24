import { defineConfig } from 'vite';

// `npm run dev` serves the page on :5199 and hands the world and the socket to a room server
// started beside it: (cd ../server && go run . -any-origin).
const server = 'http://127.0.0.1:8787';

export default defineConfig({
  // The linked package (file:../..) would otherwise bring its own copy of three.
  resolve: { dedupe: ['three'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: {
    port: 5199,
    strictPort: true,
    fs: { allow: ['../..'] },
    proxy: { '/world.json': server, '/stats': server, '/ws': { target: server, ws: true } },
  },
});
