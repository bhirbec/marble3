import { applyStyles } from './style';
import { lockLandscape } from './orientation';

// Feather-style expand / compress corner icons — monochrome, crisp at any size.
const EXPAND = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/></svg>`;
const COMPRESS = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"/></svg>`;

/* A fullscreen toggle button (top-right) for the game worlds. Uses the Fullscreen API, and hides
   itself where that isn't available rather than presenting a dead control. Safari on iPhone gained
   the Fullscreen API in 17.2, so the button now appears there too — the feature check below picks
   that up on its own. (It does NOT bring orientation locking with it; see ./orientation.) */
export function mountFullscreenButton(container: HTMLElement): () => void {
  const btn = document.createElement('button');
  btn.setAttribute('data-testid', 'fullscreen-toggle');
  btn.setAttribute('aria-label', 'toggle fullscreen');
  applyStyles(btn, {
    position: 'absolute',
    top: '14px',
    right: '14px', // outermost in the corner, with the ⋮ menu to its left on the same row
    zIndex: '200',
    /* 42, not 40, to match the ⋮ menu's collapsed box — that box is content-sized so it can widen
       for its links, making it a 40px toggle plus 1px of border. Equal sizes and a shared top:14
       are what actually line the two up. */
    width: '42px',
    height: '42px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '10px',
    border: '1px solid rgba(255,255,255,0.25)',
    background: 'rgba(18,18,26,0.9)',
    color: '#fff',
    cursor: 'pointer',
  });

  const sync = () => { btn.innerHTML = document.fullscreenElement ? COMPRESS : EXPAND; };
  const toggle = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      // Fullscreen the whole page. Surface failures (don't swallow) so a blocked request is visible.
      // Chain the landscape lock onto success: browsers that allow locking at all only allow it
      // while fullscreen, so this is the one moment the request can be granted.
      document.documentElement.requestFullscreen?.()
        .then(lockLandscape)
        .catch((err) => console.log('fullscreen request failed', err));
    }
  };
  btn.addEventListener('click', toggle);
  // Keep this UI button from also driving the world: on the look-at-cursor routes a bubbling mousedown
  // would request pointer lock (which can swallow the fullscreen request); a touchstart would be read as
  // a look-swipe. Stop both from reaching the world's document-level handlers.
  const swallow = (e: Event) => e.stopPropagation();
  btn.addEventListener('mousedown', swallow);
  btn.addEventListener('touchstart', swallow);
  document.addEventListener('fullscreenchange', sync);
  sync();

  // Hide the button wherever the Fullscreen API isn't available, rather than showing a dead control.
  if (!document.fullscreenEnabled) btn.style.display = 'none';

  container.appendChild(btn);
  return () => {
    document.removeEventListener('fullscreenchange', sync);
    btn.remove();
  };
}
