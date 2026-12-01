import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fadeIn, fadeOut, transitionOpacity, withTransition } from '../../src/transition';

const overlays = () => document.querySelectorAll<HTMLElement>('[data-transition-overlay]');

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('screen transition', () => {
  it('fades one shared overlay to black, blocking clicks, and back', async () => {
    expect(transitionOpacity()).toBe(0);
    const out = fadeOut();
    expect(transitionOpacity()).toBe(1);
    expect(overlays()[0].style.pointerEvents).toBe('auto');
    await vi.runAllTimersAsync();
    await out;

    const back = fadeIn();
    expect(transitionOpacity()).toBe(0);
    await vi.runAllTimersAsync();
    await back;
    expect(overlays()[0].style.pointerEvents).toBe('none');
    expect(overlays().length).toBe(1);
  });

  it('withTransition runs the swap while the screen is black, and waits for it', async () => {
    const seen: number[] = [];
    const done = withTransition(async () => {
      seen.push(transitionOpacity());
      await new Promise((r) => setTimeout(r, 5000));
      seen.push(transitionOpacity());
    });
    await vi.runAllTimersAsync();
    await done;
    expect(seen).toEqual([1, 1]);
    expect(transitionOpacity()).toBe(0);
  });
});
