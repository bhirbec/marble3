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

  it('stays up when another load starts inside the settle window', () => {
    const fps = world();
    mountLoadingScreen(fps);
    const manager = THREE.DefaultLoadingManager;

    manager.onStart?.('model.gltf', 0, 1);
    manager.onLoad?.();
    vi.advanceTimersByTime(200);
    manager.onStart?.('model.bin', 1, 2); // a gltf asks for its buffers once its JSON has parsed
    vi.advanceTimersByTime(1000);
    expect(fps.resume).not.toHaveBeenCalled();

    manager.onLoad?.();
    vi.advanceTimersByTime(400);
    expect(fps.resume).toHaveBeenCalledOnce();
  });

  it('gives up after 30 seconds, so an asset that never arrives cannot block entry', () => {
    const fps = world();
    mountLoadingScreen(fps);
    THREE.DefaultLoadingManager.onStart?.('stuck.glb', 0, 1);
    vi.advanceTimersByTime(29_000);
    expect(fps.resume).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(fps.resume).toHaveBeenCalledOnce();
  });

  it('keeps calling the handler it replaced, and takes its overlay away once dismissed', () => {
    const manager = THREE.DefaultLoadingManager;
    const before = manager.onProgress;
    const own = vi.fn();
    manager.onProgress = own;
    const fps = world();
    const screen = mountLoadingScreen(fps);
    document.body.appendChild(screen.overlay);

    manager.onProgress('a.webp', 1, 2);
    expect(own).toHaveBeenCalledWith('a.webp', 1, 2);
    screen.dismiss();
    screen.dismiss();
    expect(fps.resume).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(300);
    expect(document.body.contains(screen.overlay)).toBe(false);
    expect(manager.onProgress).toBe(own);
    manager.onProgress = before;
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
