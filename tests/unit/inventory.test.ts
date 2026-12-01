import { describe, expect, it, vi } from 'vitest';

import { Inventory, createInventoryHud } from '../../src/inventory';

describe('Inventory', () => {
  it('counts additions and removals per id', () => {
    const inv = new Inventory();
    inv.add('wood', 2);
    inv.add('wood');
    expect(inv.count('wood')).toBe(3);
    expect(inv.has('wood')).toBe(true);
    expect(inv.remove('wood', 3)).toBe(true);
    expect(inv.has('wood')).toBe(false);
  });

  it('refuses to remove more than it holds, without emitting a change', () => {
    const inv = new Inventory();
    inv.add('gem');
    const onChange = vi.fn();
    inv.addEventListener('change', onChange);
    expect(inv.remove('gem', 2)).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    expect(inv.count('gem')).toBe(1);
  });

  it('emits change on every add and every removal that happens, keeping what is left', () => {
    const inv = new Inventory();
    const onChange = vi.fn();
    inv.addEventListener('change', onChange);
    inv.add('wood', 3);
    expect(inv.remove('wood')).toBe(true);
    expect(inv.count('wood')).toBe(2);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('lists ids with their counts', () => {
    const inv = new Inventory();
    inv.add('a', 1);
    inv.add('b', 4);
    expect(inv.list()).toEqual([{ id: 'a', count: 1 }, { id: 'b', count: 4 }]);
  });
});

describe('createInventoryHud', () => {
  it('renders a chip per item, hides when empty, and re-renders on change', () => {
    const inv = new Inventory();
    const parent = document.createElement('div');
    const hud = createInventoryHud(inv, parent);

    const el = parent.querySelector('[data-testid="inventory"]') as HTMLElement;
    expect(el.style.display).toBe('none');

    inv.add('wood', 2);
    const chips = el.querySelectorAll('[data-testid="inv-item"]');
    expect(chips.length).toBe(1);
    expect(chips[0].textContent).toBe('wood ×2');
    expect(el.style.display).toBe('flex');

    hud.dispose();
    expect(parent.contains(el)).toBe(false);
    inv.add('stone'); // listener detached: must not throw or resurrect the element
    expect(parent.querySelector('[data-testid="inventory"]')).toBeNull();
  });
});
