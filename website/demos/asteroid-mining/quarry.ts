import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

import { Asteroid, CENTRE, CYAN, GOLD, WIDTH, clamp, hash3, voxelAttributes, voxelMaterial } from './seed';

/* The film's asteroid, made to be mined. It is the same height map, drawn in 16 × 16 column
   chunks so a dig redraws only the chunks it touched, with ore in the hills: cells of lit crystal
   the cuts uncover. Digging lowers columns through the engine's VoxelTerrain.setHeight, which
   rebuilds Bullet's ground round them; nothing here is volumetric, so a hill is dug from the top
   and its sides, never tunnelled. */

const CHUNK = 16;
const CHUNKS = Math.ceil(WIDTH / CHUNK);
/** Chunks nearer the camera than this draw the bevelled block; farther ones a plain box. */
const NEAR = 44;
/** No column is dug more than this far below where it started: the asteroid has a bottom. */
const MAX_DEPTH = 14;

export type Ore = 0 | 1 | 2;
/** A block a dig took out: where it was and what it was. */
export type Cell = { x: number; y: number; z: number; ore: Ore };
export type TerrainHit = { point: THREE.Vector3; normal: THREE.Vector3; x: number; z: number; distance: number };

type Chunk = {
  mesh: THREE.InstancedMesh;
  near: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  centre: THREE.Vector3;
  glow: THREE.InstancedBufferAttribute;
  emit: THREE.InstancedBufferAttribute;
  /** Instance of each drawn cell, keyed by `key(x, y, z)`. */
  index: Map<number, number>;
};

const key = (x: number, y: number, z: number) => (x * WIDTH + z) * 256 + y;

/**
 * The film's block with its edges cut flat instead of rounded: 44 triangles to RoundedBoxGeometry's
 * 108, the same 5.5% bevel catching the light. Ten thousands of them are on screen at once.
 */
const chamfered = (size: number, bevel: number) => {
  const [h, c] = [size / 2, size / 2 - size * bevel];
  const points: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    points.push(new THREE.Vector3(sx * h, sy * c, sz * c), new THREE.Vector3(sx * c, sy * h, sz * c), new THREE.Vector3(sx * c, sy * c, sz * h));
  }
  return new ConvexGeometry(points);
};

/** A chunk's geometry: `shape`'s vertices with the chunk's own per-instance glow and colour. */
const withInstances = (shape: THREE.BufferGeometry, from: THREE.BufferGeometry) => {
  const geometry = new THREE.BufferGeometry();
  geometry.index = shape.index;
  for (const name of ['position', 'normal']) geometry.setAttribute(name, shape.getAttribute(name));
  for (const name of ['aGlow', 'aEmit']) geometry.setAttribute(name, from.getAttribute(name));
  return geometry;
};
const m = new THREE.Matrix4();
const colour = new THREE.Color();
const p = new THREE.Vector3();
const prev = new THREE.Vector3();

export class Quarry extends Asteroid {
  /** The height map as generated, before any digging. */
  original: number[][] = [];
  /** Blocks dug so far, and the ore among them. */
  dug = 0;
  private chunks: (Chunk | undefined)[] = [];
  private material = voxelMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.02 }, this.uniforms);
  private bevelled = chamfered(1, 0.055);
  private box = new THREE.BoxGeometry(1, 1, 1);
  private eye = new THREE.Vector3(Infinity, 0, 0);
  private hot = new Map<number, { chunk: number; instance: number; heat: number }>();

  /** Whether column (`x`, `z`) is part of the asteroid, not the empty square round it. */
  inside(x: number, z: number) {
    return x >= 0 && z >= 0 && x < WIDTH && z < WIDTH && this.surface(x + 0.5, z + 0.5) >= 0;
  }

  /**
   * What cell (`x`, `y`, `z`) is made of: ore lies in veins through the hills, never in the floor
   * the robot stands on, and the gold kind only in the hearts of the veins.
   */
  oreAt(x: number, y: number, z: number): Ore {
    const d = Math.hypot(x + 0.5 - CENTRE, z + 0.5 - CENTRE);
    if (d < 15 || y > this.original[x][z] || this.original[x][z] - this.ball(d) < 2.5) return 0;
    const vein = this.simplex.noise3d(x / 6.5, y / 4.5, z / 6.5);
    const roll = hash3(x, y + 101, z);
    if (vein > 0.7 && roll < 0.3) return 2;
    if (vein > 0.5 && roll < 0.4) return 1;
    return 0;
  }

  generateMeshes() {
    if (!this.original.length) this.original = this.heightMap.map((col) => [...col]);
    for (let c = 0; c < CHUNKS * CHUNKS; c++) this.build(c);
  }

  private columnLow(x: number, z: number) {
    const at = (cx: number, cz: number) => (this.inside(cx, cz) ? this.heightMap[cx][cz] : -1);
    return Math.min(at(x - 1, z), at(x + 1, z), at(x, z - 1), at(x, z + 1));
  }

  /** Draws chunk `c` again from the height map: every block with a face open to space. */
  private build(c: number) {
    const [cx, cz] = [c % CHUNKS, Math.floor(c / CHUNKS)];
    const cells: number[] = [];
    for (let x = cx * CHUNK; x < Math.min(WIDTH, (cx + 1) * CHUNK); x++) {
      for (let z = cz * CHUNK; z < Math.min(WIDTH, (cz + 1) * CHUNK); z++) {
        if (!this.inside(x, z)) continue;
        const top = this.heightMap[x][z];
        const low = this.columnLow(x, z);
        for (let y = top; y > Math.max(0, Math.min(top - 1, low)); y--) cells.push(x, y, z);
      }
    }
    const count = cells.length / 3;
    let chunk = this.chunks[c];
    if (!count && !chunk) return;
    if (!chunk || chunk.mesh.instanceMatrix.count < count) {
      if (chunk) {
        this.three.remove(chunk.mesh);
        chunk.mesh.dispose();
      }
      // Room for what digging uncovers: a cut opens more faces than it removes.
      const room = Math.ceil(count * 1.4) + 96;
      const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), this.material, room);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, colour);
      const attributes = voxelAttributes(mesh, room);
      const [near, far] = [withInstances(this.bevelled, mesh.geometry), withInstances(this.box, mesh.geometry)];
      mesh.geometry.dispose();
      const centre = new THREE.Vector3((cx + 0.5) * CHUNK, 0, (cz + 0.5) * CHUNK);
      mesh.geometry = centre.distanceTo(this.eye) < NEAR ? near : far;
      chunk = { mesh, near, far, centre, ...attributes, index: new Map() };
      this.chunks[c] = chunk;
      this.three.add(mesh);
    }
    const { mesh, emit, glow, index } = chunk;
    index.clear();
    for (let i = 0; i < count; i++) {
      const [x, y, z] = [cells[i * 3], cells[i * 3 + 1], cells[i * 3 + 2]];
      m.setPosition(x + 0.5, y - 0.5, z + 0.5);
      mesh.setMatrixAt(i, m);
      const cut = y === this.heightMap[x][z] && y < this.original[x][z];
      mesh.setColorAt(i, this.colourOf(x, y, z, cut, colour));
      const ore = this.oreAt(x, y, z);
      const lit = ore === 2 ? 1.6 : 0.75 + 0.45 * hash3(x, y, z);
      const hue = ore === 2 ? GOLD : CYAN;
      if (ore) mesh.setColorAt(i, colour.setRGB(0.03, 0.07, 0.085));
      emit.setXYZ(i, ore ? hue.r * lit : 0, ore ? hue.g * lit : 0, ore ? hue.b * lit : 0);
      glow.setX(i, 0);
      index.set(key(x, y, z), i);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
    emit.needsUpdate = glow.needsUpdate = true;
    mesh.computeBoundingSphere();
    chunk.centre.y = mesh.boundingSphere!.center.y;
    for (const [k, h] of this.hot) if (h.chunk === c) this.hot.delete(k);
  }

  /**
   * Takes a bowl out of the ground round (`hx`, `hz`): `depth` blocks at its middle, fewer towards
   * `radius`. Returns the blocks removed, top first, for the caller to throw about.
   */
  dig(hx: number, hz: number, radius: number, depth: number): Cell[] {
    const removed: Cell[] = [];
    const dirty = new Set<number>();
    for (let x = Math.floor(hx - radius); x <= hx + radius; x++) {
      for (let z = Math.floor(hz - radius); z <= hz + radius; z++) {
        if (!this.inside(x, z)) continue;
        const d = Math.hypot(x + 0.5 - hx, z + 0.5 - hz);
        if (d > radius) continue;
        const top = this.heightMap[x][z];
        const floor = Math.max(2, this.original[x][z] - MAX_DEPTH);
        const want = Math.round(depth * (1 - (d / radius) ** 2) + 0.35 * hash3(x, top, z));
        const to = Math.max(floor, top - want);
        if (to >= top) continue;
        for (let y = top; y > to; y--) removed.push({ x, y, z, ore: this.oreAt(x, y, z) });
        this.setHeight(x, z, to);
        for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [nx, nz] = [x + dx, z + dz];
          if (nx >= 0 && nz >= 0 && nx < WIDTH && nz < WIDTH) dirty.add(Math.floor(nx / CHUNK) + Math.floor(nz / CHUNK) * CHUNKS);
        }
      }
    }
    for (const c of dirty) this.build(c);
    this.dug += removed.length;
    return removed;
  }

  /** Gives the chunks near `eye` the bevelled block and the rest the plain one. Cheap: call it every frame. */
  detail(eye: THREE.Vector3) {
    if (eye.distanceToSquared(this.eye) < 16) return;
    this.eye.copy(eye);
    for (const chunk of this.chunks) {
      if (chunk) chunk.mesh.geometry = Math.hypot(chunk.centre.x - eye.x, chunk.centre.z - eye.z) < NEAR + CHUNK / 2 ? chunk.near : chunk.far;
    }
  }

  /** Lights the edges of the top blocks round (`hx`, `hz`) as the beam heats them; `heat` 0 to 1. */
  heat(hx: number, hz: number, radius: number, heat: number) {
    for (let x = Math.floor(hx - radius); x <= hx + radius; x++) {
      for (let z = Math.floor(hz - radius); z <= hz + radius; z++) {
        if (!this.inside(x, z) || Math.hypot(x + 0.5 - hx, z + 0.5 - hz) > radius) continue;
        const c = Math.floor(x / CHUNK) + Math.floor(z / CHUNK) * CHUNKS;
        const k = key(x, this.heightMap[x][z], z);
        const instance = this.chunks[c]?.index.get(k);
        if (instance === undefined) continue;
        const h = this.hot.get(k);
        this.hot.set(k, { chunk: c, instance, heat: Math.max(h?.heat ?? 0, heat) });
      }
    }
  }

  /** Cools what the beam left: call once a frame. */
  cool(dt: number) {
    for (const [k, h] of this.hot) {
      h.heat = Math.max(0, h.heat - dt * 1.6);
      const chunk = this.chunks[h.chunk]!;
      chunk.glow.setX(h.instance, 2.2 * h.heat);
      chunk.glow.needsUpdate = true;
      if (h.heat === 0) this.hot.delete(k);
    }
  }

  /** The ground's top under a world position, or -1 off the asteroid. */
  ground(x: number, z: number) {
    const [cx, cz] = [Math.floor(x), Math.floor(z)];
    return this.inside(cx, cz) ? this.heightMap[cx][cz] : -1;
  }

  /** Where a ray first meets the drawn ground, within `far` units: marched in quarter units, then refined. */
  raycast(origin: THREE.Vector3, direction: THREE.Vector3, far: number): TerrainHit | null {
    // Off the asteroid there is no ground at any height: past the rim a ray falls through to space.
    const solid = (v: THREE.Vector3) => {
      const [x, z] = [Math.floor(v.x), Math.floor(v.z)];
      return this.inside(x, z) && v.y < this.heightMap[x][z];
    };
    const STEP = 0.25;
    prev.copy(origin);
    for (let t = STEP; t <= far; t += STEP) {
      p.copy(origin).addScaledVector(direction, t);
      if (!solid(p)) {
        prev.copy(p);
        continue;
      }
      let [lo, hi] = [t - STEP, t];
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        if (solid(p.copy(origin).addScaledVector(direction, mid))) hi = mid;
        else lo = mid;
      }
      p.copy(origin).addScaledVector(direction, hi);
      prev.copy(origin).addScaledVector(direction, lo);
      const [x, z] = [Math.floor(p.x), Math.floor(p.z)];
      const normal = new THREE.Vector3(0, 1, 0);
      // Came in through a side when the cell changed while still below the column's top.
      if (prev.y < this.heightMap[x][z] - 0.02) {
        const [px, pz] = [Math.floor(prev.x), Math.floor(prev.z)];
        normal.set(clamp(px - x, -1, 1), 0, clamp(pz - z, -1, 1));
        if (!normal.lengthSq()) normal.set(0, 1, 0);
        normal.normalize();
      }
      return { point: p.clone(), normal, x, z, distance: hi };
    }
    return null;
  }

  dispose() {
    if (this.disposed) return;
    for (const chunk of this.chunks) {
      chunk?.mesh.dispose();
      chunk?.near.dispose();
      chunk?.far.dispose();
    }
    this.material.dispose();
    this.bevelled.dispose();
    this.box.dispose();
    super.dispose();
  }
}
