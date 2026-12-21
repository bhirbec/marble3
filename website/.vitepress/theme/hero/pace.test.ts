import { describe, expect, it } from 'vitest';

import { follow, pacer } from './pace';

/** Display frames `ms` apart (with jitter), and the gaps in frames between the draws. */
const gaps = (pace: (dt: number) => number | null, ms: number, jitter: number, frames = 600) => {
  const out: number[] = [];
  let since = 0;
  for (let i = 0; i < frames; i++) {
    since++;
    const dt = (ms + jitter * Math.sin(i * 1.7)) / 1000;
    if (pace(dt) !== null) {
      out.push(since);
      since = 0;
    }
  }
  return new Set(out.slice(1));
};

describe('the backdrop pacer', () => {
  it('draws every 60 Hz frame though their intervals wander', () => {
    expect(gaps(pacer(75, false), 16.67, 0.3)).toEqual(new Set([1]));
  });

  it('draws every other 120 Hz frame, never two or three apart', () => {
    expect(gaps(pacer(75, false), 8.33, 0.2)).toEqual(new Set([2]));
  });

  it('halved, draws every other 60 Hz frame', () => {
    expect(gaps(pacer(75, true), 16.67, 0.3)).toEqual(new Set([2]));
  });

  it('hands the draw the seconds since the last one', () => {
    const pace = pacer(75, true);
    pace(0.016);
    expect(pace(0.017)).toBeCloseTo(0.033, 6);
  });
});

describe('the pointer lean', () => {
  it('moves towards the pointer a little each frame, never past it, and never jumps', () => {
    let lean = 0;
    let largest = 0;
    for (let i = 0; i < 120; i++) {
      const next = follow(lean, 1, 1 / 60, 0.35);
      largest = Math.max(largest, next - lean);
      lean = next;
      expect(lean).toBeLessThanOrEqual(1);
    }
    expect(lean).toBeGreaterThan(0.99);
    expect(largest).toBeLessThan(0.05);
  });
});
