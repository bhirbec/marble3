// Dust and sparks: small cubes thrown from a point on given arcs. Authored ballistics (a closed
// form under the scene's gravity), so a burst is the same at any time it is asked for.
import * as THREE from 'three';

import { rng } from './math';

type Grain = { from: THREE.Vector3; v: THREE.Vector3; at: number; size: number; life: number; floor: number; spin: THREE.Vector3 };
const m = new THREE.Matrix4();
const p = new THREE.Vector3();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const s = new THREE.Vector3();

export class Dust {
  readonly mesh: THREE.InstancedMesh;
  private grains: Grain[] = [];
  private random = rng(77);

  /** `material` decides what the grains are: lit regolith, or unlit sparks. */
  constructor(private count: number, material: THREE.Material, private gravity: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, count);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
  }

  /**
   * Schedules `n` grains from `from` at time `at`: thrown outward at up to `speed`, upward at up to `up`.
   * A grain that comes down to `floor` stays there if `life` is 0, else every grain shrinks away over `life` seconds.
   */
  burst(at: number, from: THREE.Vector3, n: number, speed: number, up: number, size: number, floor: number, life = 0, aim?: THREE.Vector3) {
    const r = this.random;
    for (let i = 0; i < n && this.grains.length < this.count; i++) {
      const a = r() * Math.PI * 2;
      const out = speed * (0.25 + 0.75 * r());
      const v = new THREE.Vector3(Math.cos(a) * out, up * (0.2 + 0.8 * r()), Math.sin(a) * out);
      if (aim) v.addScaledVector(aim, speed * (0.4 + 0.8 * r()));
      this.grains.push({ from: from.clone(), v, at: at + 0.05 * r(), size: size * (0.5 + r()), life, floor, spin: new THREE.Vector3(r() * 9, r() * 9, r() * 9) });
    }
  }

  update(t: number) {
    let n = 0;
    for (const g of this.grains) {
      const age = t - g.at;
      if (age < 0 || (g.life && age > g.life)) continue;
      // Up and over, then down to the floor it left.
      const land = (g.v.y + Math.sqrt(g.v.y * g.v.y + 2 * this.gravity * Math.max(0, g.from.y - g.floor))) / this.gravity;
      const a = Math.min(age, land);
      p.set(g.from.x + g.v.x * a, g.from.y + g.v.y * a - 0.5 * this.gravity * a * a, g.from.z + g.v.z * a);
      q.setFromEuler(e.set(g.spin.x * a, g.spin.y * a, g.spin.z * a));
      const size = g.life ? g.size * (1 - age / g.life) : g.size;
      this.mesh.setMatrixAt(n++, m.compose(p, q, s.setScalar(size)));
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
