import * as THREE from 'three';

import { applyStyles } from './style';

/* The player's item inventory. A tiny id → count map that emits a 'change' event so a HUD
   (or anything else) can re-render. Lives on the Player (the interact/collision pickup paths
   already carry the player). */
export class Inventory extends THREE.EventDispatcher<{ change: object }> {
  private items = new Map<string, number>();

  add(id: string, n = 1) {
    this.items.set(id, (this.items.get(id) ?? 0) + n);
    this.dispatchEvent({ type: 'change' });
  }

  // Remove up to `n`; returns false (no change) if there aren't enough.
  remove(id: string, n = 1): boolean {
    const c = this.items.get(id) ?? 0;
    if (c < n) return false;
    if (c === n) this.items.delete(id);
    else this.items.set(id, c - n);
    this.dispatchEvent({ type: 'change' });
    return true;
  }

  has(id: string): boolean { return (this.items.get(id) ?? 0) > 0; }
  count(id: string): number { return this.items.get(id) ?? 0; }
  list(): { id: string; count: number }[] {
    return [...this.items.entries()].map(([id, count]) => ({ id, count }));
  }
}

/* A minimal inventory HUD: a row of item chips, bottom-left, that re-renders on the
   inventory's 'change' event. Appended to `parent` (the game container) so it's removed
   when the game is unmounted. Returns dispose() to detach the listener + DOM explicitly. */
export function createInventoryHud(inventory: Inventory, parent: HTMLElement): { dispose: () => void } {
  const el = document.createElement('div');
  el.setAttribute('data-testid', 'inventory');
  applyStyles(el, {
    position: 'absolute',
    left: '12px',
    bottom: '12px',
    display: 'flex',
    gap: '8px',
    fontFamily: 'monospace',
    fontSize: '14px',
    zIndex: '150',
    pointerEvents: 'none',
  });

  const render = () => {
    const items = inventory.list();
    el.style.display = items.length ? 'flex' : 'none';
    el.replaceChildren(
      ...items.map(({ id, count }) => {
        const chip = document.createElement('span');
        chip.setAttribute('data-testid', 'inv-item');
        chip.textContent = count > 1 ? `${id} ×${count}` : id;
        applyStyles(chip, {
          background: 'rgba(0,0,0,0.6)',
          color: '#fff',
          padding: '4px 10px',
          borderRadius: '8px',
        });
        return chip;
      }),
    );
  };

  render();
  const onChange = () => render();
  inventory.addEventListener('change', onChange);
  parent.appendChild(el);

  return {
    dispose() {
      inventory.removeEventListener('change', onChange);
      el.remove();
    },
  };
}
