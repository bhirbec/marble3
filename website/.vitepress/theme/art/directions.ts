import { ref } from 'vue';

import type { ArtId } from './logos';

/* The five art directions. Light and dark stay VitePress's own toggle; a direction is chosen
   apart from it, kept in localStorage, and set as <html data-art> (before paint, by the script in
   config.ts, which must list the same ids). `?art=<id>` shows one without remembering it. */

export const ARTS: { id: ArtId; label: string }[] = [
  { id: 'prism', label: 'Prism' },
  { id: 'blueprint', label: 'Blueprint' },
  { id: 'arcade', label: 'Arcade' },
  { id: 'paper', label: 'Paper' },
  { id: 'nebula', label: 'Nebula' },
];

export const STORAGE_KEY = 'wasmotion-art';

export const art = ref<ArtId>('prism');

export const syncArt = () => {
  const id = document.documentElement.dataset.art as ArtId | undefined;
  if (id && ARTS.some((a) => a.id === id)) art.value = id;
};

export const chooseArt = (id: ArtId) => {
  art.value = id;
  document.documentElement.dataset.art = id;
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Private mode: the choice lasts for the page.
  }
};
