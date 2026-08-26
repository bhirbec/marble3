// A reusable fade-to-black screen transition. A single full-screen black <div> on document.body
// (a module singleton, so it survives React route changes) driven by a CSS opacity transition,
// layered above the game canvas. Call fadeOut/fadeIn around a scene change to fade between worlds.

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

/* Fade the screen to black. Blocks clicks while opaque. */
export async function fadeOut(): Promise<void> {
  const el = getOverlay();
  el.style.pointerEvents = 'auto';
  el.style.opacity = '1';
  await wait(FADE_MS);
}

/* Fade the screen back in from black. */
export async function fadeIn(): Promise<void> {
  const el = getOverlay();
  el.style.opacity = '0';
  await wait(FADE_MS);
  el.style.pointerEvents = 'none';
}

/* Fade out, run `swap` while black, then fade back in. For in-place swaps. */
export async function withTransition(swap: () => void | Promise<void>): Promise<void> {
  await fadeOut();
  await swap();
  await wait(60);
  await fadeIn();
}

/* Current overlay opacity (0..1) — used by tests to observe the fade. */
export function transitionOpacity(): number {
  return overlay ? Number(overlay.style.opacity || '0') : 0;
}
