import { TOUCH_ENABLED } from './player/player';
import { applyStyles } from './style';

/* Landscape handling for the 3D worlds on phones.

   A first-person world held upright is close to unusable — a sliver of view, and the on-screen
   controls crowd each other. So we want landscape, and how far we can get depends on the browser:

   - `screen.orientation.lock()` is the only thing that actually rotates a device, and it needs
     fullscreen. Chrome/Samsung on Android have had it since Chrome 38 — the majority of phones.
   - Safari has it on NO platform (`version_added: false` in browser-compat-data). Note this is
     specifically about lock(): iPhones do have the `screen.orientation` interface (16.4) and the
     Fullscreen API (17.2), so "fullscreen works on my iPhone" is true and still doesn't help here.
   - Desktop Chrome/Firefox expose lock() but always throw NotSupportedError.

   So the prompt below is the floor that works everywhere, and on the browsers that can lock it
   also offers to do it — one tap, since the lock needs both fullscreen and a user gesture. */

// The "rotate your device" overlay, shown on touchscreens held in portrait and hidden the moment
// the phone turns. Covers the world and swallows input, since the world beneath is not playable.
// Desktop never sees it. Returns a dispose fn.
export function mountOrientationPrompt(container: HTMLElement): () => void {
  if (!TOUCH_ENABLED) {
    return () => {};
  }

  const el = document.createElement('div');
  el.setAttribute('data-testid', 'rotate-prompt');
  applyStyles(el, {
    /* Fixed, and anchored on all four sides, so this tracks the viewport rather than the game
       container. The container is `absolute; width/height: 100%`, which resolves against the
       initial containing block — and on a phone that goes stale after the fullscreen-exit +
       rotate sequence, leaving the overlay a small box in the corner instead of a full cover.
       Fixed positioning sidesteps the container's box entirely. */
    position: 'fixed',
    top: '0',
    right: '0',
    bottom: '0',
    left: '0',
    zIndex: '400', // above the world chrome (fullscreen 200, ⋮ menu 200) — nothing is usable in portrait
    display: 'none',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    /* Sizes are set by `rescale` below rather than declared here — see the note there for why
       vw and % are both unusable in this particular spot. */
    background: 'rgba(12,12,18,0.96)',
    color: '#fff',
    textAlign: 'center',
  });
  el.innerHTML = `
    <div data-part="icon" style="animation:sge-rotate-hint 2.4s ease-in-out infinite">${PHONE_ICON}</div>
    <div data-part="title" style="font-weight:600">Rotate your device</div>
    <div data-part="sub" style="opacity:0.7;max-width:22em">This world is built for landscape.</div>
    <style>
      @keyframes sge-rotate-hint {
        0%, 40% { transform: rotate(0deg); }
        60%, 100% { transform: rotate(-90deg); }
      }
    </style>
  `;

  /* Where the browser can rotate the device for them, offer that instead of only asking. The tap
     is not a convenience — the lock needs a user gesture and fullscreen, so this button is the
     one place both are available at once. */
  if (canLockLandscape()) {
    const btn = document.createElement('button');
    btn.setAttribute('data-testid', 'rotate-for-me');
    btn.textContent = 'Rotate for me';
    btn.setAttribute('data-part', 'button');
    applyStyles(btn, {
      borderRadius: '12px',
      border: '1px solid rgba(255,255,255,0.25)',
      background: 'rgba(255,255,255,0.1)',
      color: '#fff',
      cursor: 'pointer',
    });
    btn.onclick = async () => {
      // Fullscreen first: every browser that grants the lock requires it.
      await document.documentElement.requestFullscreen?.().catch(() => {});
      await lockLandscape();
    };
    el.appendChild(btn);
  }

  container.appendChild(el);

  /* Size everything from the overlay's OWN measured width, not from vw/% units.

     Those units resolve against the layout viewport, and on a phone that viewport is left stale
     by the exit-fullscreen-then-rotate sequence — reporting roughly half the real width. That is
     what made this box render as a corner quarter, and after `position: fixed` fixed the box, the
     same bad number was still feeding the type: `6.5vw` computed small enough to hit the clamp
     floor, so the text came back visibly smaller than on a cold load.

     The overlay is fixed and anchored on all four sides, so its own rect IS the real viewport
     even when the viewport metrics lie. Measuring it sidesteps the stale value entirely. */
  const part = (name: string) => el.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
  const rescale = () => {
    // getBoundingClientRect forces layout, so this reads the post-display-flip width.
    const w = el.getBoundingClientRect().width || window.innerWidth;
    const size = (ratio: number, min: number, max: number) =>
      `${Math.round(Math.min(Math.max(w * ratio, min), max))}px`;

    applyStyles(el, {
      gap: size(0.035, 14, 22),
      padding: size(0.06, 20, 40),
      font: `500 ${size(0.042, 15, 20)}/1.5 system-ui, sans-serif`,
    });
    part('icon').style.width = size(0.2, 64, 110);
    part('title').style.fontSize = size(0.065, 22, 34);
    const btn = el.querySelector<HTMLElement>('[data-part="button"]');
    if (btn) {
      applyStyles(btn, {
        marginTop: size(0.015, 4, 10),
        padding: `${size(0.034, 12, 18)} ${size(0.07, 22, 36)}`,
        font: `600 ${size(0.046, 16, 22)} system-ui, sans-serif`,
      });
    }
  };

  /* Three triggers for one decision, because the media query alone has proven unreliable across
     the exit-fullscreen-then-rotate sequence on phones: the viewport can settle a frame or two
     after the event. `sync` is idempotent, so the extra calls cost a style write at worst. */
  const portrait = matchMedia('(orientation: portrait)');
  const sync = () => {
    el.style.display = portrait.matches ? 'flex' : 'none';
    // Only measurable once it's laid out, so rescale after the display flip, not before.
    if (portrait.matches) rescale();
  };
  portrait.addEventListener('change', sync);
  window.addEventListener('resize', sync);
  window.addEventListener('orientationchange', sync);
  document.addEventListener('fullscreenchange', sync);
  sync();

  return () => {
    portrait.removeEventListener('change', sync);
    window.removeEventListener('resize', sync);
    window.removeEventListener('orientationchange', sync);
    document.removeEventListener('fullscreenchange', sync);
    el.remove();
  };
}

/* Ask the browser to hold landscape. Best-effort by nature: it only sticks on Chromium/Android
   and only while fullscreen. Failure is a normal outcome, not an error — the prompt is what
   covers the devices that say no. */
export async function lockLandscape(): Promise<void> {
  // Cast because `lock` isn't in TypeScript's DOM lib — it isn't a standardised API, which is
  // the same reason this is best-effort at runtime. Optional-called, so a browser without it
  // takes no action rather than throwing.
  const orientation = screen.orientation as ScreenOrientation & {
    lock?: (orientation: 'landscape') => Promise<void>;
  };
  try {
    await orientation?.lock?.('landscape');
  } catch {
    // Unsupported or not fullscreen. The rotate prompt handles it.
  }
}

// ---- private ----

/* Whether offering to rotate is honest. Both halves matter: desktop Chrome and Firefox expose
   lock() and unconditionally throw NotSupportedError, so the method existing proves nothing on
   its own — pairing it with the Fullscreen API (which the lock requires anyway) keeps the button
   off browsers that would only fail. Safari fails the first check on every platform. */
const canLockLandscape = (): boolean =>
  typeof (screen.orientation as { lock?: unknown } | undefined)?.lock === 'function'
  && document.fullscreenEnabled;

// Sized by its wrapper (width:100% + the 1:1 viewBox) rather than fixed attributes, so it scales
// with the type instead of shrinking into a corner of a full-screen overlay.
const PHONE_ICON = `<svg style="width:100%;height:auto;display:block" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2" width="10" height="20" rx="2"/><line x1="11" y1="18.5" x2="13" y2="18.5"/></svg>`;
