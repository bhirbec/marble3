import type { Credit } from '../example';

const CC_BY = { license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' };
const CHANGED = 'packed as one GLB, textures resized to 1024 px WebP, geometry Draco-compressed';

export const CREDITS: Credit[] = [
  {
    work: '“Cyberpunk Gun / Carbon 2185” model',
    credit: 'urbanmasque',
    source: 'https://sketchfab.com/3d-models/cyberpunk-gun-carbon-2185-899b0efda82b4ed88ee86ec3df780894',
    ...CC_BY,
    changes: CHANGED,
  },
  {
    work: '“Rockets Gun” model',
    credit: 'Likeness3d',
    source: 'https://sketchfab.com/3d-models/rockets-gun-fc788bd6da37478ba84a1209bb15cf0a',
    ...CC_BY,
    changes: `materials converted to metal/roughness, ${CHANGED}`,
  },
  {
    work: '“Sci-fi Gun” model',
    credit: 'Harry_L',
    source: 'https://sketchfab.com/3d-models/sci-fi-gun-53b158b0d5a54b4491b09d1fb3058e29',
    ...CC_BY,
    changes: CHANGED,
  },
  {
    work: 'Floor tile',
    credit: 'the Wasmotion author',
    source: 'https://github.com/bhirbec/wasmotion/tree/main/website/demos/quick-fps/assets',
    license: 'MIT, with Wasmotion',
    licenseUrl: 'https://github.com/bhirbec/wasmotion/blob/main/LICENSE',
  },
  {
    work: 'Draco decoder',
    credit: 'Google, shipped with three.js',
    source: 'https://github.com/google/draco',
    license: 'Apache 2.0',
    licenseUrl: 'https://github.com/google/draco/blob/main/LICENSE',
  },
];
