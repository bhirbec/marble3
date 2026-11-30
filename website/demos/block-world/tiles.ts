import * as THREE from 'three';

/* The block faces, painted pixel by pixel at start-up from a seeded random: moss over plum soil,
   slate, amber ore and a glowing crystal ore. Original to this example; nothing is downloaded. */

const PX = 16;

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type Paint = (x: number, y: number, r: () => number) => string;

const tile = (seed: number, paint: Paint): THREE.CanvasTexture => {
  const canvas = Object.assign(document.createElement('canvas'), { width: PX, height: PX });
  const c = canvas.getContext('2d')!;
  const r = rng(seed);
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      c.fillStyle = paint(x, y, r);
      c.fillRect(x, y, 1, 1);
    }
  }
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapLinearFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

const pick = (r: () => number, colours: string[]) => colours[Math.floor(r() * colours.length)];
const MOSS = ['#2f9e8a', '#36b39b', '#2a8c7c', '#48c4a7'];
const SOIL = ['#7a4659', '#86506a', '#6c3d50', '#93607a'];
const SLATE = ['#5d6b85', '#66758f', '#56627a', '#707f98'];

const moss: Paint = (_x, _y, r) => (r() < 0.04 ? '#f4d35e' : pick(r, MOSS));
const soil: Paint = (_x, _y, r) => (r() < 0.06 ? '#b07a8f' : pick(r, SOIL));
// The moss hangs over the soil's top edge by a ragged two to five pixels.
const mossSide: Paint = (x, y, r) => (y < 2 + ((x * 7) % 4) ? pick(r, MOSS) : soil(x, y, r));
const slate: Paint = (x, y, r) => ((x + y * 3) % 11 === 0 && r() < 0.7 ? '#46516a' : pick(r, SLATE));
const veins = (seed: number) => {
  const spots = rng(seed);
  const at = Array.from({ length: 5 }, () => [Math.floor(spots() * 13) + 1, Math.floor(spots() * 13) + 1]);
  return (x: number, y: number) => at.some(([vx, vy]) => Math.abs(x - vx) + Math.abs(y - vy) < 2);
};
const ore = (colours: string[], vein: (x: number, y: number) => boolean): Paint => (x, y, r) => (vein(x, y) ? pick(r, colours) : slate(x, y, r));

export const blockMaterials = () => {
  const crystals = veins(60);
  const textures = {
    moss: tile(1, moss),
    mossSide: tile(2, mossSide),
    soil: tile(3, soil),
    slate: tile(4, slate),
    amber: tile(5, ore(['#f2a33a', '#ffbf5a', '#d8892a'], veins(50))),
    crystal: tile(6, ore(['#7ff0ff', '#b8f7ff', '#4fd3f0'], crystals)),
    // Only the crystals glow: the same veins, black elsewhere.
    glow: tile(7, (x, y) => (crystals(x, y) ? '#9ff6ff' : '#000000')),
  };
  const lambert = (map: THREE.Texture, glow?: THREE.Texture) =>
    new THREE.MeshLambertMaterial({ map, ...(glow && { emissive: 0xffffff, emissiveMap: glow, emissiveIntensity: 0.55 }) });
  const side = lambert(textures.mossSide);
  return {
    textures: Object.values(textures),
    types: {
      // BoxGeometry face order: +x, -x, +y (top), -y, +z, -z.
      moss: [side, side, lambert(textures.moss), lambert(textures.soil), side, side],
      soil: lambert(textures.soil),
      slate: lambert(textures.slate),
      amber: lambert(textures.amber),
      crystal: lambert(textures.crystal, textures.glow),
    } as Record<string, THREE.Material | THREE.Material[]>,
  };
};
