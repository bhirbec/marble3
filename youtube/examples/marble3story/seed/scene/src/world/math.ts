// Seeded numbers and easing: the scene must be the same program on every run (the kit films it twice).

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** 0 before `a`, 1 after `b`, linear between. */
export const ramp = (a: number, b: number, v: number) => clamp((v - a) / (b - a));
export const smooth = (u: number) => {
  u = clamp(u);
  return u * u * (3 - 2 * u);
};
export const smoother = (u: number) => {
  u = clamp(u);
  return u * u * u * (u * (u * 6 - 15) + 10);
};
/** Smoothstep between two values of `v`. */
export const step = (a: number, b: number, v: number) => smooth((v - a) / (b - a));
export const easeIn = (u: number) => clamp(u) ** 3;
export const easeOut = (u: number) => 1 - (1 - clamp(u)) ** 3;
export const easeInOut = (u: number) => {
  u = clamp(u);
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
};
/** Overshoots by about a tenth, then settles: a part snapping home. */
export const easeOutBack = (u: number, s = 1.6) => {
  u = clamp(u) - 1;
  return 1 + (s + 1) * u * u * u + s * u * u;
};
/** A bump that is 1 at `u` = 0 and decays to 0 by `u` = 1. */
export const decay = (u: number, k = 4) => (u < 0 ? 0 : Math.exp(-k * u));

/** A hash of three integers to [0, 1). */
export const hash3 = (x: number, y: number, z: number) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

/** A seeded generator of numbers in [0, 1). */
export const rng = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
