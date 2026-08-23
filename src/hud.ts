import { applyStyles } from './style';

export const HUD_SLOTS = ['top', 'top-left', 'bottom', 'center'] as const;
export type HudSlot = typeof HUD_SLOTS[number];

type HudBar = {
  value: number;
  max: number;
  color: string;
  slot?: HudSlot;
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

  const slots = {
    top: slot({ top: '20px', left: '20px', right: '20px', alignItems: 'center' }),
    'top-left': slot({ top: '20px', left: '20px', alignItems: 'flex-start' }),
    bottom: slot({ bottom: '20px', left: '20px', right: '20px', alignItems: 'center' }),
    center: slot({ inset: '0', alignItems: 'center', justifyContent: 'center' }),
  } satisfies Record<HudSlot, HTMLElement>;
  Object.values(slots).forEach((el) => root.appendChild(el));

  const items = new Map<string, HudItem>();
  const upsert = (id: string, slotName: HudSlot, build: () => HudItem): HudItem => {
    const item = items.get(id);
    if (item && item.slot === slotName) return item;
    item?.el.remove();
    const next = build();
    slots[slotName].appendChild(next.el);
    items.set(id, next);
    return next;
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
    banner(text: string) {
      if (!text) {
        items.get('__banner__')?.el.remove();
        items.delete('__banner__');
        return;
      }
      const item = upsert('__banner__', 'center', () => {
        const el = document.createElement('div');
        applyStyles(el, {
          padding: '12px 18px',
          borderRadius: '14px',
          background: 'rgba(18,18,26,0.88)',
          color: '#ffffff',
          font: '600 20px/1.2 system-ui, sans-serif',
          textAlign: 'center',
          boxShadow: '0 10px 30px rgba(0, 0, 0, 0.28)',
        });
        return { slot: 'center', el };
      });
      item.el.textContent = text;
    },
    dispose() {
      items.clear();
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
