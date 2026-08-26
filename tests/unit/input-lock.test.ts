import { describe, expect, it, vi } from 'vitest';

import { restoreInput, suspendInput } from '../../src/input-lock';
import type { Player } from '../../src/player';
import type { LookAtCursor } from '../../src/cursor';

const fakePlayer = () => ({ inputController: { enabled: true } }) as unknown as Player;
const fakeCursor = () => ({ setActive: vi.fn() }) as unknown as LookAtCursor;

describe('suspendInput / restoreInput', () => {
  it('toggles the input controller and the cursor as a pair', () => {
    const player = fakePlayer();
    const cursor = fakeCursor();
    suspendInput(player, cursor);
    expect(player.inputController.enabled).toBe(false);
    expect((cursor as unknown as { setActive: ReturnType<typeof vi.fn> }).setActive).toHaveBeenLastCalledWith(false);
    restoreInput(player, cursor);
    expect(player.inputController.enabled).toBe(true);
    expect((cursor as unknown as { setActive: ReturnType<typeof vi.fn> }).setActive).toHaveBeenLastCalledWith(true);
  });

  it('works without a cursor', () => {
    const player = fakePlayer();
    suspendInput(player);
    expect(player.inputController.enabled).toBe(false);
    restoreInput(player);
    expect(player.inputController.enabled).toBe(true);
  });
});
