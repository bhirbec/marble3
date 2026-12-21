// The effects, each a closed form of time so any frame can be drawn in any order: sand thrown as
// small blocks, soft dust, bolts, flashes and engine trails.
import * as THREE from 'three';

import { clamp, rng } from './math';

const m = new THREE.Matrix4();
const p = new THREE.Vector3();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const s = new THREE.Vector3();
const c = new THREE.Color();

type Grain = { t0: number; life: number; p0: THREE.Vector3; v0: THREE.Vector3; size: number; floor: number; drag: number; spin: number; tone: number };

/** Sand and chips as lit cubes: thrown, slowed by the air, falling, resting where they land, shrinking away. */
export class Grains {
  readonly mesh: THREE.InstancedMesh;
  private list: Grain[] = [];
  private sorted = false;
  private maxLife = 0;
  private random = rng(4711);

  constructor(private capacity: number, material: THREE.Material, private gravity = 14, private palette = [new THREE.Color(0.86, 0.6, 0.38)]) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.mesh.geometry.setAttribute('aGlow', new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1));
    this.mesh.count = 0;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
  }

  /** `n` grains from `at` at time `t0`, thrown along `dir` (plus a spread) at up to `speed`. */
  burst(t0: number, at: THREE.Vector3, n: number, speed: number, dir: THREE.Vector3, spread: number, size: number, floor: number, life = 2.6, drag = 1.2) {
    const r = this.random;
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(spread).add(dir).normalize().multiplyScalar(speed * (0.35 + 0.65 * r()));
      this.list.push({ t0: t0 + 0.04 * r(), life: life * (0.6 + 0.4 * r()), p0: at.clone(), v0: v, size: size * (0.45 + 0.8 * r()), floor, drag, spin: 3 + 9 * r(), tone: r() });
      this.maxLife = Math.max(this.maxLife, life);
    }
    this.sorted = false;
  }

  update(t: number) {
    if (!this.sorted) {
      this.list.sort((a, b) => a.t0 - b.t0);
      this.sorted = true;
    }
    let lo = 0;
    let hi = this.list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.list[mid].t0 < t - this.maxLife) lo = mid + 1;
      else hi = mid;
    }
    let n = 0;
    for (let i = lo; i < this.list.length && n < this.capacity; i++) {
      const g = this.list[i];
      if (g.t0 > t) break;
      const age = t - g.t0;
      if (age > g.life) continue;
      const k = g.drag;
      const reach = (1 - Math.exp(-k * age)) / k;
      p.copy(g.p0).addScaledVector(g.v0, reach);
      p.y -= (this.gravity / k) * (age - reach);
      const landed = p.y < g.floor;
      if (landed) p.y = g.floor;
      const a = landed ? g.spin * 0.3 : g.spin * age;
      q.setFromEuler(e.set(a, a * 0.7, a * 0.4));
      const size = g.size * (1 - clamp((age - g.life * 0.55) / (g.life * 0.45)));
      this.mesh.setMatrixAt(n, m.compose(p, q, s.setScalar(size)));
      this.mesh.setColorAt(n, c.copy(this.palette[Math.floor(g.tone * this.palette.length)]));
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** A soft round puff, drawn once into a canvas. */
const puffTexture = () => {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const r = rng(99);
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const d = Math.sqrt(dx * dx + dy * dy) * 2;
      const a = Math.max(0, 1 - d) ** 1.8;
      const k = (y * size + x) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = 255;
      img.data[k + 3] = Math.round(255 * a * (0.8 + 0.2 * r()));
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

type Puff = { t0: number; life: number; p0: THREE.Vector3; v: THREE.Vector3; r0: number; r1: number; alpha: number; colour: THREE.Color; rise: number };

/** Soft dust: camera-facing puffs that grow, drift and thin out. */
export class Dust {
  readonly mesh: THREE.InstancedMesh;
  private list: Puff[] = [];
  private sorted = false;
  private maxLife = 0;
  private random = rng(2026);
  private alpha: THREE.InstancedBufferAttribute;

  constructor(private capacity: number, additive = false) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.alpha.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aAlpha', this.alpha);
    const material = new THREE.MeshBasicMaterial({ map: puffTexture(), transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: true });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vAlpha;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vAlpha;')
        .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= vAlpha;');
    };
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 5;
  }

  /** `n` puffs from `at`, drifting along `dir` at up to `speed`, growing from `r0` to `r1` over `life`. */
  burst(t0: number, at: THREE.Vector3, n: number, speed: number, dir: THREE.Vector3, spread: number, r0: number, r1: number, life: number, alpha: number, colour: THREE.Color, rise = 0.6) {
    const r = this.random;
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(r() - 0.5, (r() - 0.3) * 0.6, r() - 0.5).multiplyScalar(spread).add(dir).multiplyScalar(speed * (0.3 + 0.7 * r()));
      const o = new THREE.Vector3(r() - 0.5, r() * 0.5, r() - 0.5).multiplyScalar(r0);
      this.list.push({ t0: t0 + 0.12 * r() * (i / n), life: life * (0.7 + 0.3 * r()), p0: at.clone().add(o), v, r0: r0 * (0.6 + 0.6 * r()), r1: r1 * (0.6 + 0.6 * r()), alpha: alpha * (0.6 + 0.4 * r()), colour: colour.clone().multiplyScalar(0.85 + 0.3 * r()), rise });
      this.maxLife = Math.max(this.maxLife, life);
    }
    this.sorted = false;
  }

  update(t: number, camera: THREE.Camera) {
    if (!this.sorted) {
      this.list.sort((a, b) => a.t0 - b.t0);
      this.sorted = true;
    }
    camera.getWorldQuaternion(q);
    let n = 0;
    for (const g of this.list) {
      if (g.t0 > t) break;
      const age = t - g.t0;
      if (age > g.life || n >= this.capacity) continue;
      const u = age / g.life;
      const slow = (1 - Math.exp(-2 * age)) / 2;
      p.copy(g.p0).addScaledVector(g.v, slow);
      p.y += g.rise * age;
      const r = g.r0 + (g.r1 - g.r0) * (1 - (1 - u) ** 2);
      this.mesh.setMatrixAt(n, m.compose(p, q, s.set(r, r, r)));
      this.mesh.setColorAt(n, g.colour);
      this.alpha.setX(n, g.alpha * Math.min(1, age / 0.08) * (1 - u) ** 1.4);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.alpha.needsUpdate = true;
  }
}

/** An engine trail: a ribbon through where a nozzle was over the last `span` seconds, in two crossed planes. */
export class Trail {
  readonly mesh: THREE.Mesh;
  private positions: Float32Array;
  private alphas: Float32Array;

  constructor(private samples: number, private span: number, private width: number, colour: THREE.Color, opacity: number) {
    const verts = samples * 4;
    this.positions = new Float32Array(verts * 3);
    this.alphas = new Float32Array(verts);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let plane = 0; plane < 2; plane++) {
      for (let i = 0; i < samples - 1; i++) {
        const a = plane * samples * 2 + i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    g.setIndex(index);
    const material = new THREE.ShaderMaterial({
      uniforms: { uColour: { value: colour }, uOpacity: { value: opacity } },
      vertexShader: 'attribute float aAlpha; varying float vAlpha; void main() { vAlpha = aAlpha; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uColour; uniform float uOpacity; varying float vAlpha; void main() { gl_FragColor = vec4(uColour * vAlpha * uOpacity, 1.0); }',
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
  }

  /** `at(τ, out, up)` gives the nozzle and the ship's up at time τ; `strength` scales the whole trail. */
  update(t: number, at: (tau: number, out: THREE.Vector3, up: THREE.Vector3) => void, strength: number) {
    const pos = new THREE.Vector3();
    const up = new THREE.Vector3();
    const next = new THREE.Vector3();
    const side = new THREE.Vector3();
    for (let i = 0; i < this.samples; i++) {
      const u = i / (this.samples - 1);
      const tau = t - u * this.span;
      at(tau, pos, up);
      at(tau - this.span / this.samples, next, side);
      const along = next.sub(pos).normalize();
      side.crossVectors(along, up).normalize();
      const w = this.width * (1 - u) ** 0.7 * (0.35 + 0.65 * Math.min(1, i / 2));
      const a = strength * (1 - u) ** 1.6;
      for (let plane = 0; plane < 2; plane++) {
        const dir = plane ? up : side;
        const k = plane * this.samples * 2 + i * 2;
        this.positions.set([pos.x + dir.x * w, pos.y + dir.y * w, pos.z + dir.z * w], k * 3);
        this.positions.set([pos.x - dir.x * w, pos.y - dir.y * w, pos.z - dir.z * w], (k + 1) * 3);
        this.alphas[k] = this.alphas[k + 1] = a;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.aAlpha.needsUpdate = true;
  }
}

/** Soft additive glows (engines, bolts, flashes): camera-facing quads set every frame. */
export class Glows {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;

  constructor(private capacity: number) {
    const material = new THREE.MeshBasicMaterial({ map: puffTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 6;
  }

  begin(camera: THREE.Camera) {
    this.n = 0;
    camera.getWorldQuaternion(q);
  }

  add(at: THREE.Vector3, size: number, colour: THREE.Color, gain: number) {
    if (this.n >= this.capacity || gain <= 0.001) return;
    this.mesh.setMatrixAt(this.n, m.compose(at, q, s.setScalar(size)));
    this.mesh.setColorAt(this.n, c.copy(colour).multiplyScalar(gain));
    this.n++;
  }

  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
