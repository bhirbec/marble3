import { CARD, applyStyles } from './style';

/* Screen chrome for a world: score lines, bars, a banner, buttons, a dialog.
 *
 * Slots are a closed set of positions, not free-form CSS — a game says where a thing belongs, not
 * how to lay it out. `above-center` and `below-center` hug a centred playfield from outside; the
 * distance is one CSS variable (`--hud-gap`) the game sets from the size of its own board, because
 * only the game knows how big that is. */
export const HUD_SLOTS = ['top', 'top-left', 'above-center', 'below-center', 'bottom', 'center', 'rail'] as const;
export type HudSlot = typeof HUD_SLOTS[number];

const FLASH_ANIMATION = 'sge-hud-flash';

type HudBar = {
  value: number;
  max: number;
  color: string;
  slot?: HudSlot;
};

type HudDialog = {
  title: string;
  lines: string[];
  onClose: () => void;
};

type HudItem = {
  slot: HudSlot;
  el: HTMLElement;
  fill?: HTMLElement;
};

export type Hud = ReturnType<typeof createHud>;

export function createHud() {
  const root = document.createElement('div');
  applyStyles(root, {
    position: 'absolute',
    inset: '0',
    zIndex: '220',
    pointerEvents: 'none',
  });

  // The blink for `hint`. A keyframe needs a stylesheet — inline styles cannot express one — so the
  // HUD carries its own, scoped by an unlikely animation name and removed with the root.
  const style = document.createElement('style');
  style.textContent = `@keyframes ${FLASH_ANIMATION}{0%,46%{opacity:1}54%,100%{opacity:.18}}`;
  root.appendChild(style);

  const slots = {
    top: slot({ top: '20px', left: '20px', right: '20px', alignItems: 'center' }),
    'top-left': slot({ top: '20px', left: '20px', alignItems: 'flex-start' }),
    'above-center': slot({ left: '0', right: '0', bottom: 'calc(50% + var(--hud-gap, 24vh))', alignItems: 'center' }),
    'below-center': slot({ left: '0', right: '0', top: 'calc(50% + var(--hud-gap, 24vh))', alignItems: 'center' }),
    bottom: slot({ bottom: '20px', left: '20px', right: '20px', alignItems: 'center' }),
    // A screen-sized layer for a panel that positions itself along an edge (e.g. a leaderboard rail).
    // Before `center`, so the dialog scrim painted into that slot dims it too.
    rail: slot({ inset: '0' }),
    center: slot({ inset: '0', alignItems: 'center', justifyContent: 'center' }),
  } satisfies Record<HudSlot, HTMLElement>;
  Object.values(slots).forEach((el) => root.appendChild(el));

  // A row rather than a column, for slots that hold side-by-side controls.
  applyStyles(slots['below-center'], { flexDirection: 'row', justifyContent: 'center' });
  applyStyles(slots['above-center'], { flexDirection: 'row', justifyContent: 'center', gap: '18px' });

  const items = new Map<string, HudItem>();
  // Click handlers live here rather than in the closure `upsert` builds, so re-declaring a button
  // with a new handler rebinds it instead of firing the one it was first created with.
  const handlers = new Map<string, () => void>();
  const upsert = (id: string, slotName: HudSlot, build: () => HudItem): HudItem => {
    const item = items.get(id);
    if (item && item.slot === slotName) return item;
    item?.el.remove();
    const next = build();
    slots[slotName].appendChild(next.el);
    items.set(id, next);
    return next;
  };

  const remove = (id: string) => {
    items.get(id)?.el.remove();
    items.delete(id);
    handlers.delete(id);
  };

  return {
    root,
    text(id: string, text: string, slotName: HudSlot = 'top-left') {
      const item = upsert(id, slotName, () => {
        const el = document.createElement('div');
        applyStyles(el, {
          color: '#ffffff',
          whiteSpace: 'pre-line',
        });
        return { slot: slotName, el };
      });
      item.el.textContent = text;
    },
    /* An arcade attract-prompt: the same line, blinking, so it reads as an invitation to start
       rather than as a caption nobody looks at. */
    hint(text: string, slotName: HudSlot = 'bottom') {
      if (!text) return remove('__hint__');
      const item = upsert('__hint__', slotName, () => {
        const el = document.createElement('div');
        applyStyles(el, {
          color: '#ffffff',
          font: '700 15px/1 system-ui, sans-serif',
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          textShadow: '0 2px 10px rgba(0,0,0,0.55)',
          animation: `${FLASH_ANIMATION} 1.25s ease-in-out infinite`,
        });
        return { slot: slotName, el };
      });
      item.el.textContent = text;
    },
    bar(id: string, { value, max, color, slot: slotName = 'top' }: HudBar) {
      const item = upsert(id, slotName, () => {
        const el = document.createElement('div');
        applyStyles(el, {
          width: 'min(240px, 40vw)',
          height: '12px',
          borderRadius: '999px',
          overflow: 'hidden',
          background: 'rgba(255,255,255,0.18)',
          boxShadow: '0 1px 2px rgba(0, 0, 0, 0.45)',
        });
        const fill = document.createElement('div');
        applyStyles(fill, {
          height: '100%',
          width: '0%',
          transition: 'width 120ms linear',
        });
        el.appendChild(fill);
        return { slot: slotName, el, fill };
      });
      item.fill!.style.background = color;
      item.fill!.style.width = `${Math.max(0, Math.min(1, max > 0 ? value / max : 0)) * 100}%`;
    },
    /* The one interactive element. The HUD root and its slots are pointer-transparent so the world
       underneath stays clickable, so a button has to opt back in for itself. */
    button(id: string, label: string, onClick: () => void, slotName: HudSlot = 'top-left') {
      const item = upsert(id, slotName, () => {
        const el = document.createElement('button');
        applyStyles(el, {
          pointerEvents: 'auto',
          padding: '8px 16px',
          borderRadius: '999px',
          border: '1px solid rgba(255,255,255,0.22)',
          background: 'rgba(18,18,26,0.85)',
          color: '#ffffff',
          font: '600 13px/1 system-ui, sans-serif',
          cursor: 'pointer',
        });
        el.addEventListener('click', () => handlers.get(id)?.());
        return { slot: slotName, el };
      });
      handlers.set(id, onClick);
      item.el.textContent = label;
    },
    banner(text: string) {
      if (!text) return remove('__banner__');
      const item = upsert('__banner__', 'center', () => {
        const el = document.createElement('div');
        applyStyles(el, {
          // pre-line because callers write multi-line banners ("Game over\n…") and without it the
          // newline collapsed into a space; a max width so a long one is a card, not a full-bleed
          // stripe across the world.
          maxWidth: 'min(520px, 78vw)',
          whiteSpace: 'pre-line',
          padding: '14px 20px',
          borderRadius: '14px',
          background: 'rgba(18,18,26,0.88)',
          color: '#ffffff',
          font: '600 18px/1.45 system-ui, sans-serif',
          textAlign: 'center',
          boxShadow: '0 10px 30px rgba(0, 0, 0, 0.28)',
        });
        return { slot: 'center', el };
      });
      item.el.textContent = text;
    },
    /* A card over a dimmed world: a title, a few lines, and one way out. Unlike `banner` it takes
       the pointer, so the click that dismisses it never reaches the world behind. Pass no dialog to
       close it. */
    dialog(content: HudDialog | null) {
      if (!content) return remove('__dialog__');
      remove('__dialog__');

      const backdrop = document.createElement('div');
      applyStyles(backdrop, {
        position: 'absolute',
        inset: '0',
        pointerEvents: 'auto',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background: 'rgba(6,8,16,0.62)',
        backdropFilter: 'blur(2px)',
      });

      const card = document.createElement('div');
      applyStyles(card, {
        maxWidth: 'min(460px, 100%)',
        maxHeight: '100%',
        overflowY: 'auto',
        padding: '22px 24px',
        ...CARD,
      });

      const heading = document.createElement('h2');
      applyStyles(heading, { margin: '0 0 12px', font: '700 20px/1.2 system-ui, sans-serif', color: '#ffffff' });
      heading.textContent = content.title;
      card.appendChild(heading);

      content.lines.forEach((line) => {
        const p = document.createElement('p');
        applyStyles(p, { margin: '0 0 10px', font: '400 15px/1.55 system-ui, sans-serif' });
        p.textContent = line;
        card.appendChild(p);
      });

      const close = document.createElement('button');
      applyStyles(close, {
        marginTop: '8px',
        padding: '9px 18px',
        borderRadius: '999px',
        border: 'none',
        background: '#ffd24a',
        color: '#1a1a24',
        font: '700 14px/1 system-ui, sans-serif',
        cursor: 'pointer',
      });
      close.textContent = 'Got it';
      close.addEventListener('click', () => handlers.get('__dialog__')?.());
      card.appendChild(close);

      // Clicking the dimmed area closes too, but a click inside the card must not.
      card.addEventListener('click', (event) => event.stopPropagation());
      backdrop.addEventListener('click', () => handlers.get('__dialog__')?.());
      backdrop.appendChild(card);

      handlers.set('__dialog__', content.onClose);
      slots.center.appendChild(backdrop);
      items.set('__dialog__', { slot: 'center', el: backdrop });
      close.focus();
    },
    // Attach an element the engine did not build, or remove it. One per slot; null to remove.
    mount(slotName: HudSlot, el: HTMLElement | null) {
      const id = `__mount__${slotName}`;
      if (items.get(id)?.el === el) return;
      remove(id);
      if (!el) return;
      slots[slotName].appendChild(el);
      items.set(id, { slot: slotName, el });
    },
    dispose() {
      items.clear();
      handlers.clear();
      root.remove();
    },
  };
}

const slot = (styles: Partial<CSSStyleDeclaration>) => {
  const el = document.createElement('div');
  applyStyles(el, {
    position: 'absolute',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    pointerEvents: 'none',
    ...styles,
  });
  return el;
};
