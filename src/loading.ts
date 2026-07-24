import * as THREE from 'three';

import { applyStyles } from './style';

/* The loading screen: an opaque overlay with a progress bar that covers a world while its
   assets stream in, so the player never sees the half-built scene (black skybox, popping
   models/guns). Mounted automatically by FPS.start().

   How it measures: every loader in the app is constructed without an explicit manager
   (TextureLoader, CubeTextureLoader, GLTFLoader), so all asset traffic reports to
   THREE.DefaultLoadingManager — one global hook sees skybox faces, world models from the
   S3 store, gun viewmodels, everything. The world is PAUSED while covered (physics and
   game logic frozen — enemies can't attack a player who can't see) but rendering continues
   underneath, so the reveal is a complete scene.

   Dismissal, whichever comes first:
   - the manager's queue drains and stays drained for SETTLE_MS (loads chain: a gltf's
     buffers/textures start only after its JSON parses, so a single onLoad isn't "done")
   - no asset traffic at all within the first SETTLE_MS (asset-less or fully cached world)
   - TIMEOUT_MS elapses — a slow or failed asset must never hard-block entry; remaining
     assets keep streaming in after the reveal.

   The manager's callbacks are global singletons: the previous handlers are saved on mount
   and restored on dismissal/dispose, so screens never stack across world navigations.

   COUNTERS ARE CUMULATIVE: THREE.DefaultLoadingManager's itemsLoaded/itemsTotal only ever
   grow over the app's lifetime — they're never reset (there's no API to). So the raw numbers
   would read 31/31, then 41/41, then 51/51… as you move between worlds. We therefore capture
   a baseline (the drained count carried over from the previous world) on this screen's first
   callback and show progress RELATIVE to it, so every world's bar counts from 0.

   TIMING MATTERS: the manager only announces the idle→busy transition (onStart) — an
   in-flight transfer emits nothing until an item finishes. So the screen must hook the
   manager BEFORE the world requests its first asset: it's created in the FPS
   constructor (world code loads assets between `new FPS()` and `fps.start()`), and the
   overlay element is attached to the world's container later, in start(). */
// How long the queue must stay drained after the last item before revealing — covers
// chained loads (a gltf's buffers/textures only start after its JSON parses). This is
// pure added black time after the real loading ends, so keep it as small as chains allow.
const SETTLE_MS = 350;
// How long to wait for a FIRST load before deciding the world is asset-less. Worlds
// request their assets synchronously between `new FPS()` and `start()`, so this can be
// much shorter than the settle.
const GRACE_MS = 150;
const TIMEOUT_MS = 30_000;
// The opaque cover appears instantly (its job is hiding the half-built scene), but the
// label + bar fade in only if loading is still going after this long — a fast/cached
// load reads as a brief dark transition instead of a flashing progress bar.
const SHOW_UI_MS = 700;

export function mountLoadingScreen(
  fps: { pause(): void; resume(): void },
): { overlay: HTMLElement; dismiss: () => void } {
  const overlay = document.createElement('div');
  applyStyles(overlay, {
    position: 'absolute',
    inset: '0',
    zIndex: '300', // above the world chrome (menu/fullscreen sit at 200)
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '14px',
    background: '#12121a', // the world-chrome ink, fully opaque
    color: '#e8e8ee',
    font: '600 14px/1 system-ui, sans-serif',
    transition: 'opacity 250ms ease',
  });

  // The progress UI, hidden until SHOW_UI_MS (see above).
  const ui = document.createElement('div');
  applyStyles(ui, {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '14px',
    opacity: '0',
    transition: 'opacity 300ms ease',
  });
  const label = document.createElement('div');
  label.textContent = 'Loading…';
  const barTrack = document.createElement('div');
  applyStyles(barTrack, {
    width: 'min(260px, 60vw)',
    height: '6px',
    borderRadius: '3px',
    background: 'rgba(255,255,255,0.15)',
    overflow: 'hidden',
  });
  const barFill = document.createElement('div');
  applyStyles(barFill, {
    width: '0%',
    height: '100%',
    borderRadius: '3px',
    background: '#63e0bf', // the brand teal (index.css link color)
    transition: 'width 200ms ease',
  });
  barTrack.appendChild(barFill);
  ui.appendChild(label);
  ui.appendChild(barTrack);
  overlay.appendChild(ui);
  const showUiTimer = setTimeout(() => { ui.style.opacity = '1'; }, SHOW_UI_MS);

  fps.pause();

  const manager = THREE.DefaultLoadingManager;
  const previous = {
    onStart: manager.onStart,
    onProgress: manager.onProgress,
    onLoad: manager.onLoad,
    onError: manager.onError,
  };

  let disposed = false;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;

  // The manager's cumulative count when THIS screen started (captured on the first callback):
  // the previous world drained to loaded === total === base, so subtracting base yields this
  // world's own 0-based progress. See "COUNTERS ARE CUMULATIVE" above.
  let base = -1;
  const relative = (loaded: number, total: number): { loaded: number; total: number } => {
    if (base < 0) base = loaded; // first signal — the count carried over from the previous world
    const l = Math.max(0, loaded - base);
    return { loaded: l, total: Math.max(l, total - base) };
  };

  const dismiss = () => {
    if (disposed) return;
    disposed = true;
    clearTimeout(settleTimer);
    clearTimeout(hardTimeout);
    clearTimeout(showUiTimer);
    Object.assign(manager, previous);
    fps.resume();
    overlay.style.opacity = '0';
    setTimeout(() => overlay.remove(), 300);
  };

  // (Re)arm the quiet timer: dismissal happens only after the queue stays quiet.
  const armSettle = (ms: number) => {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(dismiss, ms);
  };

  manager.onStart = (url, loaded, total) => {
    clearTimeout(settleTimer); // new traffic — stay covered
    relative(loaded, total); // seed the baseline from the first item's start
    previous.onStart?.(url, loaded, total);
  };
  manager.onProgress = (url, loaded, total) => {
    const r = relative(loaded, total);
    barFill.style.width = `${Math.round((r.loaded / Math.max(r.total, 1)) * 100)}%`;
    label.textContent = `Loading… ${r.loaded}/${r.total}`;
    previous.onProgress?.(url, loaded, total);
  };
  manager.onLoad = () => {
    barFill.style.width = '100%';
    armSettle(SETTLE_MS); // queue drained — dismiss unless more loads chain in
    previous.onLoad?.();
  };
  manager.onError = (url) => {
    // A failed asset counts as "done" for readiness purposes; the world copes without it.
    previous.onError?.(url);
  };

  // Nothing requested at all within the grace window (asset-less world; the hooks are
  // installed before any world code runs, so a cache hit still fires onStart) → the
  // timer simply expires. Any traffic before then cancels it via onStart.
  armSettle(GRACE_MS);
  const hardTimeout = setTimeout(dismiss, TIMEOUT_MS);

  return { overlay, dismiss };
}
