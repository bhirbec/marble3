// Where the two ships are at any time, and which way they face. Authored, not simulated: positions
// are functions of time along the route, and attitude is what a pilot would feel there: the nose
// along the velocity, the wings banked so lift answers gravity plus the turn (so a loop goes over
// inverted by itself), plus the skiff's own rolls.
import * as THREE from 'three';

import { flightFloor } from '../world/terrain';
import { clamp, smooth, smoother } from '../world/math';
import { altitudeAt, bar, LOOP, LOOP_SECONDS, rollAt, route, sAt, T } from './course';

const UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const d = new THREE.Vector3();
const m = new THREE.Matrix4();

export type Pose = { p: THREE.Vector3; q: THREE.Quaternion; f: THREE.Vector3; u: THREE.Vector3 };
export const pose = (): Pose => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), f: new THREE.Vector3(0, 0, 1), u: new THREE.Vector3(0, 1, 0) });

/** A position function memoised on a fine time grid: attitude and trails ask for the same instants many times. */
const memo = (f: (t: number, out: THREE.Vector3) => THREE.Vector3) => {
  const cache = new Map<number, THREE.Vector3>();
  return (t: number, out: THREE.Vector3) => {
    const k = Math.round(t * 960);
    let v = cache.get(k);
    if (!v) {
      if (cache.size > 40000) cache.clear();
      v = f(k / 960, new THREE.Vector3());
      cache.set(k, v);
    }
    return out.copy(v);
  };
};

const loopBase = new THREE.Vector3();
const loopFwd = new THREE.Vector3();
let loopReady = false;

const rawSkiff = (t: number, out: THREE.Vector3) => {
  if (t > LOOP.start && t < LOOP.start + LOOP_SECONDS) {
    if (!loopReady) {
      loopReady = true;
      rawSkiff(LOOP.start, loopBase);
      route.heading(sAt(LOOP.start), loopFwd);
    }
    const th = (2 * Math.PI * (t - LOOP.start)) / LOOP_SECONDS;
    return out.copy(loopBase).addScaledVector(loopFwd, LOOP.radius * Math.sin(th)).addScaledVector(UP, LOOP.radius * (1 - Math.cos(th)));
  }
  route.at(sAt(t), out);
  // The floor is sampled a little ahead and behind, so the skiff rises before a crest rather than on it.
  let y = 0;
  const g = new THREE.Vector3();
  for (const [dt, w] of [[-0.12, 0.2], [0, 0.35], [0.12, 0.25], [0.26, 0.2]] as const) {
    route.at(sAt(t + dt), g);
    y += w * flightFloor(g.x, g.z);
  }
  out.y = y + altitudeAt(t);
  return out;
};
export const skiffAt = memo(rawSkiff);

/** Lift's direction for a body at `t` on path `at`: gravity plus the turn's acceleration, square to the nose. */
const attitude = (at: (t: number, out: THREE.Vector3) => THREE.Vector3, t: number, roll: number, g: number, out: Pose, smoothing = 0.18) => {
  at(t, out.p);
  at(t + 1 / 120, a);
  at(t - 1 / 120, b);
  out.f.subVectors(a, b).normalize();
  const H = smoothing;
  at(t + H, a);
  at(t - H, b);
  c.copy(a).add(b).addScaledVector(out.p, -2).multiplyScalar(1 / (H * H));
  c.addScaledVector(UP, g);
  c.addScaledVector(out.f, -c.dot(out.f));
  if (c.lengthSq() < 1e-6) c.copy(UP).addScaledVector(out.f, -out.f.y);
  out.u.copy(c.normalize());
  if (roll) out.u.applyAxisAngle(out.f, roll);
  d.crossVectors(out.u, out.f).normalize();
  out.u.crossVectors(out.f, d).normalize();
  // Local +x is the left wing, +y up, +z the nose.
  out.q.setFromRotationMatrix(m.makeBasis(d, out.u, out.f));
  return out;
};

export const skiff = (t: number, out: Pose) => attitude(skiffAt, t, rollAt(t), 13, out);

// ---- The hunter: how far behind the skiff it is along the route, how high and how far to the side.

/** Arc length the skiff would have reached by `t` without the loop: the hunter does not loop. */
// While the skiff loops, the route waits for it; the hunter keeps going, overshoots, and brakes back behind.
const sPlain = (t: number) => sAt(t) + 30 * clamp(t - LOOP.start, 0, LOOP_SECONDS) * (1 - smooth((t - LOOP.start - LOOP_SECONDS) / 5.5));

/** [bar, metres behind, height over the ground under it, metres to the skiff's left]. */
const TRAIL: [number, number, number, number][] = [
  [0, 520, 210, -180], [14, 420, 160, -120], [16, 150, 34, -40], [18, 82, 24, -14], [21, 66, 17, -6],
  [23.5, 58, 15, 0], [27, 54, 16, 8], [29.5, 60, 22, -16], [32.5, 66, 30, -18], [34.5, 66, 28, 0], [40, 58, 26, -6], [46.5, 60, 27, 0],
  [49.3, 60, 28, 0], [53, 62, 30, 6], [55.5, 70, 28, 0], [58, 110, 36, 0], [63.5, 180, 40, -20], [66, 120, 32, -6],
  [70, 70, 27, 0], [71.8, 58, 28, 0], [72.6, 64, 52, 6], [74, 96, 70, 40], [77, 150, 90, 130], [82, 260, 110, 380],
  [90, 420, 140, 700], [98.5, 560, 150, 1000],
];
const trail = (t: number) => {
  for (let i = 0; i < TRAIL.length - 1; i++) {
    const [b0, ...v0] = TRAIL[i];
    const [b1, ...v1] = TRAIL[i + 1];
    if (t <= bar(b1)) {
      const u = smooth((t - bar(b0)) / (bar(b1) - bar(b0)));
      return v0.map((x, k) => x + (v1[k] - x) * u);
    }
  }
  return TRAIL[TRAIL.length - 1].slice(1);
};

const left = new THREE.Vector3();
const rawHunter = (t: number, out: THREE.Vector3) => {
  const [behind, height, side] = trail(t);
  const s = sPlain(t) - behind;
  route.at(s, out);
  route.heading(s, left);
  left.set(-left.z, 0, left.x).multiplyScalar(-1);
  out.addScaledVector(left, side);
  // Over the canyon it holds its height over the plateau, not over the floor it cannot reach.
  out.y = Math.max(flightFloor(out.x, out.z), -2) + height;
  return out;
};
export const hunterAt = memo(rawHunter);

/** The hunter banks less than the skiff (a heavy ship), and its nose follows a smoothed velocity. */
export const hunter = (t: number, out: Pose) => attitude(hunterAt, t, 0, 30, out, 0.45);

/** When the hunter is close enough to matter: before this it is a speck far behind. */
export const hunterShown = (t: number) => t > bar(14.5);

// ---- Its fire: bolts from alternating guns, each with where and when it lands.

export type Bolt = { fire: number; hit: number; gun: number; aim: THREE.Vector3; kind: 'sand' | 'rock' | 'arch' };

/**
 * Each shot: [bar it lands, offset from the skiff where it lands (along its travel, to its left, up)].
 * Near misses on purpose: the skiff is never hit.
 */
const SHOTS: [number, number, number, number, Bolt['kind']?][] = [
  [24, 9, 7, -3], [24.08, -6, -9, -3], [24.2, 20, 2, -3],
  [25, 14, -8, -3], [25.5, 6, 11, -3], [26.5, 22, -4, -3], [27.25, -4, 10, -3], [28, 18, 9, -3], [28.75, 10, -11, -3],
  [29.5, 26, 3, -3], [30.25, 8, -12, -3], [30.75, 24, 9, -3],
  [34, 30, 13, 4, 'rock'], [35.5, 26, -14, 9, 'rock'], [38, 34, 14, 12, 'rock'], [42.75, 60, 22, 40, 'rock'], [42.95, 68, -22, 40, 'rock'],
  [47.6, 14, 0, -6, 'rock'], [47.75, 22, 0, -6, 'rock'], [47.9, 30, 0, -6, 'rock'],
  [50.5, 26, 12, 6, 'rock'], [52, 24, -13, 10, 'rock'], [54, 30, 11, 4, 'rock'], [55.6, -14, 0, 14, 'rock'],
  [66, 34, 12, 8, 'rock'], [67, 30, -12, 5, 'rock'], [68.5, 28, 11, 12, 'rock'], [70, 26, -11, 6, 'rock'], [71, 24, 9, 10, 'rock'],
  [72.75, 0, 0, 0, 'arch'],
];

export function bolts(needleArch: THREE.Vector3): Bolt[] {
  const ps = pose();
  return SHOTS.map(([landBar, along, toLeft, up, kind = 'sand'], k) => {
    const hit = bar(landBar);
    const fire = hit - (kind === 'arch' ? 0.42 : 0.36);
    let aim: THREE.Vector3;
    if (kind === 'arch') aim = needleArch.clone();
    else {
      skiff(hit, ps);
      const fw = route.heading(sAt(hit), new THREE.Vector3());
      const lf = new THREE.Vector3(fw.z, 0, -fw.x);
      aim = ps.p.clone().addScaledVector(fw, along).addScaledVector(lf, toLeft).addScaledVector(UP, up);
      if (kind === 'sand') aim.y = flightFloor(aim.x, aim.z) - 0.5;
    }
    return { fire, hit, gun: k % 2 ? 1 : -1, aim, kind };
  });
}

/** How hot the hunter's guns glow: a build to each shot, and the long charge before the ambush. */
export const charge = (t: number, shots: Bolt[]) => {
  let g = smoother((t - T.charge) / (T.hush - T.charge)) * (1 - smooth((t - T.ambush - 0.3) / 0.4));
  for (const s of shots) g = Math.max(g, smooth(1 - Math.abs(t - s.fire + 0.06) / 0.25));
  return g;
};
