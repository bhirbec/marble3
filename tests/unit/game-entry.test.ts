import { expect, it, vi } from 'vitest';

// Bullet TS instantiates its WebAssembly as it is imported: a page that only draws imports
// `marble3/game`, which must never reach it.
vi.mock('../../src/bullet', () => {
  throw new Error('marble3/game imported Bullet');
});

it('marble3/game draws without importing Bullet', async () => {
  const game = await import('../../src/game');
  expect(typeof game.Game).toBe('function');
  expect(typeof game.disposeGame).toBe('function');
});
