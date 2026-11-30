import * as THREE from 'three';

/* Maomi's asteroid rubble (app/src/games/asteroid/materials.tsx): twelve greys, each block drawn at
   random, so the field reads as broken rock rather than a heightmap. A function, so each mount owns
   (and frees) its materials. */

const GREYS = [0x606060, 0x686868, 0x707070, 0x787878, 0x808080, 0x888888, 0x909090, 0x989898, 0xa0a0a0, 0xa8a8a8, 0xb0b0b0, 0xb8b8b8];

export const rubble = () => ({
  types: Object.fromEntries(GREYS.map((color, i) => [`gray-${i}`, new THREE.MeshLambertMaterial({ color })])),
  getTypeAt: () => `gray-${Math.floor(Math.random() * GREYS.length)}`,
});
