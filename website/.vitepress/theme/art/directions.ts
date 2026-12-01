import { ref } from 'vue';

import { ARTS, DEFAULT_ART, type ArtId } from './ids';

/* Which art direction is on, for ArtPicker: the picker is not mounted (theme/index.ts) since the
   site settled on one style, and is kept for comparing them again. A choice lasts for the page. */

export { ARTS, type ArtId };

export const art = ref<ArtId>(DEFAULT_ART);

export const syncArt = () => {
  const id = document.documentElement.dataset.art as ArtId | undefined;
  if (id && ARTS.some((a) => a.id === id)) art.value = id;
};

export const chooseArt = (id: ArtId) => {
  art.value = id;
  document.documentElement.dataset.art = id;
  document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', `/brand/${id}.svg`);
};
