import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountFullscreenButton } from '../../src/fullscreen';

/** jsdom has no Fullscreen API; give the document one, in the given state. */
const fullscreenApi = (element: Element | null) => {
  const request = vi.fn(() => Promise.resolve());
  const exit = vi.fn();
  Object.defineProperties(document, {
    fullscreenEnabled: { value: true, configurable: true },
    fullscreenElement: { value: element, configurable: true },
    exitFullscreen: { value: exit, configurable: true },
  });
  document.documentElement.requestFullscreen = request;
  return { request, exit };
};

let unmount: () => void;
const mount = () => {
  unmount = mountFullscreenButton(document.body);
  return document.querySelector<HTMLElement>('[data-testid="fullscreen-toggle"]')!;
};
afterEach(() => {
  unmount();
  for (const key of ['fullscreenEnabled', 'fullscreenElement', 'exitFullscreen']) Reflect.deleteProperty(document, key);
});

describe('mountFullscreenButton', () => {
  it('hides itself where the Fullscreen API is missing, rather than show a dead control', () => {
    expect(mount().style.display).toBe('none');
  });

  it('enters fullscreen on the whole page, and leaves it when already there', () => {
    const windowed = fullscreenApi(null);
    const button = mount();
    expect(button.style.display).toBe('flex');
    button.click();
    expect(windowed.request).toHaveBeenCalledOnce();
    unmount();

    const full = fullscreenApi(document.documentElement);
    mount().click();
    expect(full.exit).toHaveBeenCalledOnce();
    expect(full.request).not.toHaveBeenCalled();
  });

  it('keeps its own presses from the world listening on the document', () => {
    const heard = vi.fn();
    document.addEventListener('mousedown', heard);
    document.addEventListener('touchstart', heard);
    const button = mount();
    button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    button.dispatchEvent(new Event('touchstart', { bubbles: true }));
    expect(heard).not.toHaveBeenCalled();
    document.removeEventListener('mousedown', heard);
    document.removeEventListener('touchstart', heard);
  });

  it('the returned function removes the button', () => {
    mount();
    unmount();
    expect(document.querySelector('[data-testid="fullscreen-toggle"]')).toBeNull();
  });
});
