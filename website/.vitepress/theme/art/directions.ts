import { ref } from 'vue';

import { ARTS, DEFAULT_ART, STORAGE_KEY, type ArtId } from './ids';

/* Which art direction is on. Light and dark stay VitePress's own toggle; a direction is chosen
   apart from it, kept in localStorage, and set as <html data-art>. `?art=<id>` shows one without
   remembering it. */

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
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Private mode: the choice lasts for the page.
  }
};
