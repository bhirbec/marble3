import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mountLoadingScreen } from '../../src/loading';

/* The loading gate hooks the GLOBAL THREE.DefaultLoadingManager, so each test dismisses
   its screen (which restores the previous callbacks) before the next one runs. */

const world = () => ({ pause: vi.fn(), resume: vi.fn() });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
});

describe('mountLoadingScreen', () => {
  it('pauses the world on mount and resumes on dismissal', () => {
    const fps = world();
    const screen = mountLoadingScreen(fps);
    expect(fps.pause).toHaveBeenCalledOnce();
    expect(fps.resume).not.toHaveBeenCalled();
    screen.dismiss();
    expect(fps.resume).toHaveBeenCalledOnce();
  });

  it('dismisses on its own when no asset traffic arrives within the grace window', () => {
    const fps = world();
    mountLoadingScreen(fps);
    vi.advanceTimersByTime(200); // > GRACE_MS
    expect(fps.resume).toHaveBeenCalledOnce();
  });

  it('stays covered while assets stream, then dismisses once the queue settles', () => {
    const fps = world();
    mountLoadingScreen(fps);
    const manager = THREE.DefaultLoadingManager;

    manager.onStart?.('a.webp', 0, 1);
    vi.advanceTimersByTime(250); // grace long gone — but traffic cancelled it
    expect(fps.resume).not.toHaveBeenCalled();

    manager.onProgress?.('a.webp', 1, 1);
    manager.onLoad?.();
    vi.advanceTimersByTime(400); // > SETTLE_MS
    expect(fps.resume).toHaveBeenCalledOnce();
  });

  it('shows progress relative to the cumulative baseline of previous worlds', () => {
    const fps = world();
    const screen = mountLoadingScreen(fps);
    const manager = THREE.DefaultLoadingManager;

    // A previous world drained the manager at 30/30; this world adds 10 more items.
    manager.onStart?.('a.webp', 30, 40);
    manager.onProgress?.('a.webp', 31, 40);
    expect(screen.overlay.textContent).toContain('1/10');
    screen.dismiss();
  });

  it('restores the manager callbacks it replaced', () => {
    const manager = THREE.DefaultLoadingManager;
    const before = { onStart: manager.onStart, onLoad: manager.onLoad };
    const screen = mountLoadingScreen(world());
    expect(manager.onLoad).not.toBe(before.onLoad);
    screen.dismiss();
    expect(manager.onStart).toBe(before.onStart);
    expect(manager.onLoad).toBe(before.onLoad);
  });
});
