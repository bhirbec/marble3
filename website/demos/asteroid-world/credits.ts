import type { Credit } from '../example';

export const CREDITS: Credit[] = [
  {
    work: 'Milky Way sky',
    credit: 'ESO/S. Brunier',
    source: 'https://www.eso.org/public/images/eso0932a/',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    changes: 'cut into six cube faces at 1024 px, WebP',
    // ESO's terms: the credit "should not be hidden or disassociated from the image".
    onScreen: true,
  },
];
