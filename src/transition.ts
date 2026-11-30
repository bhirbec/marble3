// A fade-to-black screen transition: one full-screen black <div> on document.body (a module
// singleton, so it outlives any one game and any route change), driven by a CSS opacity transition.

import { applyStyles } from './style';

const FADE_MS = 350;

let overlay: HTMLDivElement | null = null;

function getOverlay(): HTMLDivElement {
  if (overlay) return overlay;
  const el = document.createElement('div');
  el.setAttribute('data-transition-overlay', '');
  applyStyles(el, {
    position: 'fixed',
    inset: '0',
    background: '#000',
    opacity: '0',
    pointerEvents: 'none',
    zIndex: '1000',
    transition: `opacity ${FADE_MS}ms ease`,
  });
  document.body.appendChild(el);
  overlay = el;
  return el;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Fades the whole page to black over 350 ms. Clicks are blocked until `fadeIn()`. */
export async function fadeOut(): Promise<void> {
  const el = getOverlay();
  el.style.pointerEvents = 'auto';
  el.style.opacity = '1';
  await wait(FADE_MS);
}

/** Fades the page back in from black. */
export async function fadeIn(): Promise<void> {
  const el = getOverlay();
  el.style.opacity = '0';
  await wait(FADE_MS);
  el.style.pointerEvents = 'none';
}

/** Fades to black, awaits `swap`, then fades back in: for changing world out of sight. */
export async function withTransition(swap: () => void | Promise<void>): Promise<void> {
  await fadeOut();
  await swap();
  await wait(60);
  await fadeIn();
}

/** The opacity the overlay is at or fading to: 1 once `fadeOut()` is called, 0 otherwise. */
export function transitionOpacity(): number {
  return overlay ? Number(overlay.style.opacity || '0') : 0;
}
