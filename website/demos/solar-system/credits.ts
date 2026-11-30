import type { Credit } from '../example';

const CC_BY = { license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' };

export const CREDITS: Credit[] = [
  {
    work: 'Planet, Moon, Sun and Saturn ring textures',
    credit: 'Solar System Scope',
    source: 'https://www.solarsystemscope.com/textures/',
    ...CC_BY,
    changes: 'resized to 1024 × 512 and converted to WebP',
  },
  {
    work: 'Milky Way sky',
    credit: 'ESO/S. Brunier',
    source: 'https://www.eso.org/public/images/eso0932a/',
    ...CC_BY,
    changes: 'cut into six cube faces at 1024 px, WebP',
    // ESO's terms: the credit "should not be hidden or disassociated from the image".
    onScreen: true,
  },
  {
    work: '“Satellite” model',
    credit: 'Euan Mitchell',
    source: 'https://sketchfab.com/3d-models/satellite-90c8fafa35c84e3b90601dd3ac8d202f',
    ...CC_BY,
    changes: 'textures resized to 512 px and converted to WebP; collision proxy derived',
  },
  {
    work: '“Voyager 1” model',
    credit: 'Sidharth1',
    source: 'https://sketchfab.com/3d-models/voyager-1-f626e0b2d37b46dab4c9433306720c4b',
    ...CC_BY,
    changes: 'textures resized to 512 px and converted to WebP; collision proxy derived',
  },
];
