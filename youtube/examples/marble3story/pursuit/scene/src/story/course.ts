// The course: where the skiff flies and how fast, and the canyon cut along its line. Every time is a
// bar of the score (story.json); every place is an arc length along the route, so the canyon, the
// cave and the arches are wherever the skiff is at their bar, and moving a mark moves them with it.
import { Route, type XZ } from '../world/route';
import { clamp, smooth, smoother } from '../world/math';
import story from './story.json';

const { bpm, offset_s, beats_per_bar } = story.tempo;
export const BAR = (60 / bpm) * beats_per_bar;
/** Seconds of bar `n` of the score. */
export const bar = (n: number) => offset_s + n * BAR;
/** Every mark, in seconds. */
export const T: Record<string, number> = Object.fromEntries(Object.entries(story.marks).map(([k, v]) => [k, bar(v)]));
export const SECONDS = Math.round(T.end * 60) / 60;

// Mostly eastward, toward the ringed planet. Dunes, the chase's S-turns, the canyon, the cave, the
// second canyon and the open desert the skiff climbs away over.
const WAYPOINTS: XZ[] = [
  [-40, 0], [300, 40], [620, -20], [930, 30], [1220, 0], [1440, -55], [1610, 25], [1770, -55], [1930, 15],
  [2100, -15], [2290, -5], [2470, 55], [2650, 45], [2810, -35], [2990, -55], [3170, -5], [3340, 35],
  [3500, 25], [3670, -15], [3840, -5], [4020, 45], [4210, 30], [4400, -15], [4560, 0], [4800, 20],
  [5200, 30], [6000, 0], [7000, -40], [8600, -60], [11000, -80],
];
export const route = new Route(WAYPOINTS);

/** The skiff's ground speed in m/s: [bar, speed] keys, eased between. */
const SPEED: [number, number][] = [
  [0, 34], [16, 36], [24, 38], [31, 38], [32.5, 31], [55.3, 30], [56, 24], [63.25, 24], [64, 33], [74, 33],
  [79.5, 36], [81.5, 62], [86, 78], [98.5, 82],
];
/** The loop in the canyon: its start, and its radius. The route waits while the skiff goes round. */
export const LOOP = { radius: 13.5, start: bar(47.25) };
const LOOP_SPEED = 30;
export const LOOP_SECONDS = (2 * Math.PI * LOOP.radius) / LOOP_SPEED;

const speedAt = (t: number) => {
  for (let i = 0; i < SPEED.length - 1; i++) {
    const [b0, v0] = SPEED[i];
    const [b1, v1] = SPEED[i + 1];
    if (t <= bar(b1)) return v0 + (v1 - v0) * smooth((t - bar(b0)) / (bar(b1) - bar(b0)));
  }
  return SPEED[SPEED.length - 1][1];
};

const DT = 1 / 480;
const sTable = (() => {
  const n = Math.ceil((SECONDS + 4) / DT) + 2;
  const s = new Float64Array(n);
  s[0] = 120; // the story opens with the skiff already on its way
  for (let i = 1; i < n; i++) {
    const t = (i - 0.5) * DT;
    const looping = t > LOOP.start && t < LOOP.start + LOOP_SECONDS;
    s[i] = s[i - 1] + (looping ? 0 : speedAt(t)) * DT;
  }
  return s;
})();

/** The skiff's arc length along the route at time `t` (seconds; may be a little negative or past the end). */
export const sAt = (t: number) => {
  const f = clamp(t / DT, 0, sTable.length - 1.0001);
  const i = Math.floor(f);
  return sTable[i] + (sTable[i + 1] - sTable[i]) * (f - i);
};

/** Arc lengths of the canyon's features: wherever the skiff is at their mark. */
export const S = {
  canyon0: sAt(bar(30.4)),
  canyonFull: sAt(bar(31.75)),
  slot: sAt(T.slot),
  window: sAt(T.window),
  rockfall: sAt(T.rockfall),
  loop: sAt(LOOP.start),
  mouth: sAt(T.mouth + 0.15),
  light: sAt(T.burst - 0.1),
  needle: sAt(T.needle),
  shallow: sAt(bar(74.6)),
  canyon1: sAt(bar(75.9)),
  sign: sAt(bar(31.9)),
};

export const DEPTH = 40;
/** The canyon floor's y at arc length `s` (0 is the desert's plateau). */
export const floorAt = (s: number) => -DEPTH * smoother((s - S.canyon0) / (S.canyonFull - S.canyon0)) * (1 - smoother((s - S.shallow) / (S.canyon1 - S.shallow)));

const bump = (s: number, at: number, half: number) => smooth(1 - Math.abs(s - at) / half);

/** The canyon's width between its walls at arc length `s`. */
export const widthAt = (s: number) => {
  let w = 36 + 8 * Math.sin(s * 0.011) + 5 * Math.sin(s * 0.027 + 1.3);
  w += (14 - w) * (1 - smooth((s - S.canyon0) / 90));
  w += (8 - w) * bump(s, S.slot, 34);
  w += (30 - w) * bump(s, S.loop + 10, 60);
  if (s > S.mouth - 30 && s < S.light + 30) w += (22 - w) * smooth(Math.min(s - (S.mouth - 30), S.light + 30 - s) / 30);
  w += (15 - w) * bump(s, S.needle, 40);
  return w;
};

/** The cave's roof above the floor at `s`, or Infinity where the canyon is open to the sky. */
export const roofAt = (s: number) => {
  if (s < S.mouth || s > S.light) return Infinity;
  const u = (s - S.mouth) / (S.light - S.mouth);
  return 15 + 5 * Math.sin(u * Math.PI * 3.1) + 3 * Math.sin(u * 19);
};

/** How high the skiff flies above the ground under it, by time. */
const ALTITUDE: [number, number][] = [
  [0, 3.6], [16, 3.2], [24, 3.0], [31.25, 3.4], [33, 7], [55.4, 6.5], [56, 6], [63.5, 6.5], [64, 6.5],
  [75, 6], [76.5, 4], [79.5, 4.5], [81, 18], [86, 130], [92, 320], [98.5, 470],
];
export const altitudeAt = (t: number) => {
  for (let i = 0; i < ALTITUDE.length - 1; i++) {
    const [b0, a0] = ALTITUDE[i];
    const [b1, a1] = ALTITUDE[i + 1];
    if (t <= bar(b1)) return a0 + (a1 - a0) * smooth((t - bar(b0)) / (bar(b1) - bar(b0)));
  }
  return ALTITUDE[ALTITUDE.length - 1][1];
};

/** The skiff's own rolls, in radians about its direction of travel, on top of the banking its turns ask for. */
export const rollAt = (t: number) => {
  let r = 0;
  // A knife edge through the slot: on its side, and back.
  r += (Math.PI / 2) * smooth(1 - Math.abs(t - T.slot) / 1.1) * 1.0;
  // A full roll through the window in the fin.
  r += 2 * Math.PI * smoother((t - (T.window - 0.75)) / 1.5);
  // A roll out of the cave's mouth into the light.
  r -= 2 * Math.PI * smoother((t - (T.burst + 0.15)) / 1.3);
  // The victory roll as it climbs away.
  r += 2 * Math.PI * smoother((t - (T.boost + 1.2)) / 1.7);
  return r;
};

/** A seconds value as a fraction through [a, b]. */
export const during = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
