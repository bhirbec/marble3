import * as THREE from 'three';

/* Sparks and grit thrown from a cut: small cubes on ballistic arcs that shrink away. The film's
   Dust schedules a fixed set of bursts once; a game makes them as it goes, so this one recycles
   the oldest grain when it runs out. */

type Grain = { from: THREE.Vector3; v: THREE.Vector3; born: number; life: number; size: number; spin: THREE.Vector3 };

const m = new THREE.Matrix4();
const p = new THREE.Vector3();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const s = new THREE.Vector3();

export class Sparks {
  readonly mesh: THREE.InstancedMesh;
  private grains: Grain[] = [];
  private next = 0;

  constructor(private count: number, material: THREE.Material, private gravity: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, count);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
  }

  /** `n` grains from `from` at time `now`, thrown along `aim` and outward at up to `speed`. */
  burst(now: number, from: THREE.Vector3, aim: THREE.Vector3, n: number, speed: number, size: number, life: number) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(speed * (0.3 + 0.7 * Math.random()));
      v.addScaledVector(aim, speed * (0.4 + 0.6 * Math.random()));
      const grain = { from: from.clone(), v, born: now, life: life * (0.6 + 0.4 * Math.random()), size: size * (0.5 + Math.random()), spin: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9) };
      if (this.grains.length < this.count) this.grains.push(grain);
      else this.grains[this.next++ % this.count] = grain;
    }
  }

  update(now: number) {
    let n = 0;
    for (const g of this.grains) {
      const age = now - g.born;
      if (age < 0 || age > g.life) continue;
      p.copy(g.from).addScaledVector(g.v, age);
      p.y -= 0.5 * this.gravity * age * age;
      q.setFromEuler(e.set(g.spin.x * age, g.spin.y * age, g.spin.z * age));
      this.mesh.setMatrixAt(n++, m.compose(p, q, s.setScalar(g.size * (1 - age / g.life))));
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}
