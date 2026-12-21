// A route on the ground: a centripetal Catmull-Rom curve through waypoints, sampled densely and
// measured, so a place along it is a distance and the nearest place to a point is a lookup.
import * as THREE from 'three';

export type XZ = readonly [number, number];

const STEP = 0.5;
const CELL = 48;

export class Route {
  /** x, z every STEP of arc length. */
  readonly xs: Float64Array;
  readonly zs: Float64Array;
  readonly length: number;
  private grid = new Map<string, number[]>();

  constructor(points: readonly XZ[]) {
    const dense: number[][] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(0, i - 1)];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[Math.min(points.length - 1, i + 2)];
      const n = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.25);
      for (let k = 0; k < n; k++) dense.push(centripetal(p0, p1, p2, p3, k / n));
    }
    dense.push([...points[points.length - 1]]);
    // Resampled at equal arc length.
    const xs: number[] = [dense[0][0]];
    const zs: number[] = [dense[0][1]];
    let carry = 0;
    for (let i = 1; i < dense.length; i++) {
      const [ax, az] = dense[i - 1];
      const [bx, bz] = dense[i];
      const seg = Math.hypot(bx - ax, bz - az);
      let at = STEP - carry;
      while (at <= seg) {
        const u = at / seg;
        xs.push(ax + (bx - ax) * u);
        zs.push(az + (bz - az) * u);
        at += STEP;
      }
      carry = seg - (at - STEP);
    }
    this.xs = Float64Array.from(xs);
    this.zs = Float64Array.from(zs);
    this.length = (xs.length - 1) * STEP;
    for (let i = 0; i < xs.length; i++) {
      const key = `${Math.floor(xs[i] / CELL)},${Math.floor(zs[i] / CELL)}`;
      const list = this.grid.get(key);
      if (list) list.push(i);
      else this.grid.set(key, [i]);
    }
  }

  /** The point at arc length `s`. */
  at(s: number, out: THREE.Vector3, y = 0) {
    // Past either end the route carries straight on, so whatever follows it never stops dead.
    const f = s / STEP;
    const i = Math.min(this.xs.length - 2, Math.max(0, Math.floor(f)));
    const u = f - i;
    return out.set(this.xs[i] + (this.xs[i + 1] - this.xs[i]) * u, y, this.zs[i] + (this.zs[i + 1] - this.zs[i]) * u);
  }

  /** The unit direction of travel at `s`, on the ground plane, averaged over a few metres. */
  heading(s: number, out: THREE.Vector3) {
    const a = this.at(s - 2, new THREE.Vector3());
    this.at(s + 2, out);
    return out.sub(a).setY(0).normalize();
  }

  /**
   * The nearest place on the route between arc lengths `s0` and `s1` to (x, z): its arc length and the
   * signed distance (positive to the left of travel), or null when nothing is within `reach`.
   */
  nearest(x: number, z: number, s0: number, s1: number, reach: number): { s: number; d: number } | null {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const r = Math.ceil(reach / CELL);
    let best = -1;
    let bestD = reach * reach;
    const i0 = s0 / STEP;
    const i1 = s1 / STEP;
    for (let gx = cx - r; gx <= cx + r; gx++) {
      for (let gz = cz - r; gz <= cz + r; gz++) {
        const list = this.grid.get(`${gx},${gz}`);
        if (!list) continue;
        for (const i of list) {
          if (i < i0 || i > i1) continue;
          const d = (this.xs[i] - x) ** 2 + (this.zs[i] - z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
    }
    if (best < 0) return null;
    // Refine on the segment either side of the sample.
    let s = best * STEP;
    let dist = Math.sqrt(bestD);
    for (const j of [best - 1, best]) {
      if (j < 0 || j + 1 >= this.xs.length) continue;
      const ax = this.xs[j];
      const az = this.zs[j];
      const bx = this.xs[j + 1] - ax;
      const bz = this.zs[j + 1] - az;
      const u = Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz)));
      const d = Math.hypot(ax + bx * u - x, az + bz * u - z);
      if (d < dist) {
        dist = d;
        s = (j + u) * STEP;
      }
    }
    const j = Math.min(this.xs.length - 2, Math.floor(s / STEP));
    const tx = this.xs[j + 1] - this.xs[j];
    const tz = this.zs[j + 1] - this.zs[j];
    // Left of travel, with y up and travel along (tx, tz): the cross product's sign.
    const side = tx * (z - this.zs[j]) - tz * (x - this.xs[j]) < 0 ? 1 : -1;
    return { s, d: side * dist };
  }
}

function centripetal(p0: XZ, p1: XZ, p2: XZ, p3: XZ, u: number): number[] {
  const knot = (a: XZ, b: XZ) => Math.max(1e-4, Math.hypot(b[0] - a[0], b[1] - a[1]) ** 0.5);
  const t1 = knot(p0, p1);
  const t2 = t1 + knot(p1, p2);
  const t3 = t2 + knot(p2, p3);
  const t = t1 + (t2 - t1) * u;
  const mix = (a: XZ | number[], b: XZ | number[], ta: number, tb: number) => {
    const w = (t - ta) / (tb - ta);
    return [a[0] * (1 - w) + b[0] * w, a[1] * (1 - w) + b[1] * w];
  };
  const a1 = mix(p0, p1, 0, t1);
  const a2 = mix(p1, p2, t1, t2);
  const a3 = mix(p2, p3, t2, t3);
  const b1 = mix(a1, a2, 0, t2);
  const b2 = mix(a2, a3, t1, t3);
  return mix(b1, b2, t1, t2);
}
