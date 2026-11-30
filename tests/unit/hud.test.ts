import { beforeEach, describe, expect, it, vi } from 'vitest';

import { HUD_SLOTS, createHud, type Hud } from '../../src/hud';

let hud: Hud;
beforeEach(() => {
  hud = createHud();
  document.body.appendChild(hud.root);
});

describe('createHud', () => {
  it('creates every slot exactly once, plus its own keyframe stylesheet', () => {
    // 7 slots + 1 <style> under the root.
    expect(hud.root.children.length).toBe(HUD_SLOTS.length + 1);
    const styles = hud.root.querySelectorAll('style');
    expect(styles.length).toBe(1);
    expect(styles[0].textContent).toContain('sge-hud-flash');
  });

  it('dispose removes the root from the document', () => {
    expect(document.body.contains(hud.root)).toBe(true);
    hud.dispose();
    expect(document.body.contains(hud.root)).toBe(false);
  });
});

describe('text', () => {
  it('renders into the requested slot and upserts by id', () => {
    hud.text('score', 'Score: 1', 'top');
    hud.text('score', 'Score: 2', 'top');
    const matches = [...hud.root.querySelectorAll('div')].filter((el) => el.children.length === 0 && el.textContent?.startsWith('Score'));
    expect(matches.length).toBe(1);
    expect(matches[0].textContent).toBe('Score: 2');
  });

  it('moves the element when the same id switches slot', () => {
    hud.text('score', 'A', 'top');
    hud.text('score', 'B', 'bottom');
    const matches = [...hud.root.querySelectorAll('div')].filter((el) => el.children.length === 0 && (el.textContent === 'A' || el.textContent === 'B'));
    expect(matches.length).toBe(1);
    expect(matches[0].textContent).toBe('B');
  });
});

describe('button', () => {
  it('re-declaring a button rebinds its handler instead of firing the first one', () => {
    const first = vi.fn();
    const second = vi.fn();
    hud.button('go', 'Go', first);
    hud.button('go', 'Go again', second);
    const btn = hud.root.querySelector('button')!;
    expect(btn.textContent).toBe('Go again');
    btn.click();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });
});

describe('bar', () => {
  it('clamps the fill between 0% and 100%', () => {
    hud.bar('hp', { value: 150, max: 100, color: 'red' });
    const fill = hud.root.querySelector('div[style*="width"] > div') as HTMLElement;
    expect(fill.style.width).toBe('100%');
    hud.bar('hp', { value: -5, max: 100, color: 'red' });
    expect(fill.style.width).toBe('0%');
  });

  it('shows an empty bar when max is zero', () => {
    hud.bar('hp', { value: 5, max: 0, color: 'red' });
    const fill = hud.root.querySelector('div[style*="width"] > div') as HTMLElement;
    expect(fill.style.width).toBe('0%');
  });
});

describe('pointer events', () => {
  it('lets clicks through to the world everywhere but on its buttons', () => {
    hud.text('score', 'Score: 1');
    hud.button('go', 'Go', () => {});
    expect(hud.root.style.pointerEvents).toBe('none');
    expect(hud.root.querySelector('button')!.style.pointerEvents).toBe('auto');
  });
});

describe('hint', () => {
  it('blinks via the hud keyframe and clears on empty text', () => {
    hud.hint('press any key');
    const el = [...hud.root.querySelectorAll('div')].find((d) => d.children.length === 0 && d.textContent === 'press any key')!;
    expect(el.style.animation).toContain('sge-hud-flash');
    hud.hint('');
    expect([...hud.root.querySelectorAll('div')].some((d) => d.textContent === 'press any key')).toBe(false);
  });
});

describe('banner and dialog', () => {
  it('banner upserts and clears on empty text', () => {
    hud.banner('Game over\nnice run');
    hud.banner('Game over\nnice run');
    const banners = [...hud.root.querySelectorAll('div')].filter((d) => d.children.length === 0 && d.textContent?.startsWith('Game over'));
    expect(banners.length).toBe(1);
    hud.banner('');
    expect([...hud.root.querySelectorAll('div')].some((d) => d.textContent?.startsWith('Game over'))).toBe(false);
  });

  it('dialog renders title and lines, and both close paths fire onClose', () => {
    const onClose = vi.fn();
    hud.dialog({ title: 'Rules', lines: ['one', 'two'], onClose });
    expect(hud.root.querySelector('h2')?.textContent).toBe('Rules');
    expect([...hud.root.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['one', 'two']);
    [...hud.root.querySelectorAll('button')].find((b) => b.textContent === 'Got it')!.click();
    expect(onClose).toHaveBeenCalledOnce();
    hud.dialog(null);
    expect(hud.root.querySelector('h2')).toBeNull();
  });

  it('a click on the dimmed world fires onClose of the dialog showing; one inside the card does not', () => {
    const replaced = vi.fn();
    const onClose = vi.fn();
    hud.dialog({ title: 'First', lines: [], onClose: replaced });
    hud.dialog({ title: 'Rules', lines: [], onClose });
    expect(hud.root.querySelectorAll('h2').length).toBe(1);

    const card = hud.root.querySelector('h2')!.parentElement!;
    card.click();
    expect(onClose).not.toHaveBeenCalled();
    card.parentElement!.click();
    expect(onClose).toHaveBeenCalledOnce();
    expect(replaced).not.toHaveBeenCalled();
  });
});

describe('mount', () => {
  it('holds one element per slot and removes on null', () => {
    const a = document.createElement('nav');
    const b = document.createElement('aside');
    hud.mount('rail', a);
    hud.mount('rail', b);
    expect(hud.root.contains(a)).toBe(false);
    expect(hud.root.contains(b)).toBe(true);
    hud.mount('rail', null);
    expect(hud.root.contains(b)).toBe(false);
  });
});
