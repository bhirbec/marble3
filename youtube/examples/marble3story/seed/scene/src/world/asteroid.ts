// The asteroid: Marble3's VoxelTerrain with its own height function (a small round world with a
// basin ringed by hills) and its own drawing: one instanced mesh of bevelled blocks, of which the
// first `loose.length` instances are the blocks the story lifts out of the hills.
import * as THREE from 'three';
import { VoxelTerrain } from 'marble3/terrain/voxels';

import { clamp, hash3, lerp, step } from './math';
import { cube, glowUniforms, voxelAttributes, voxelMaterial } from './voxels';

export const WIDTH = 176;
export const CENTRE = WIDTH / 2;
const DISC = 84; // the world's radius, in columns
const SPHERE = 112; // the radius of the ball the ground is the cap of
const DOME = 42; // the ground's height at the centre

/** A block the story takes out of the ground: its cell and what removes it. */
export type Loose = { x: number; y: number; z: number; use: 'gather' | 'mine'; score: number };

export class Asteroid extends VoxelTerrain {
  mesh!: THREE.InstancedMesh;
  glow!: THREE.InstancedBufferAttribute;
  /** Instance `i` of `mesh` is `loose[i]`, at rest where it was generated. */
  loose: Loose[] = [];
  readonly uniforms = glowUniforms(0.5, 0.22);
  /** How many blocks the gathering lifts; set before `generate()`. */
  gather = 0;
  /** Columns the miner cuts, as `x,z` to the layers removed; set before `generate()`. */
  mine = new Map<string, number>();
  /** The ground left once every loose block is gone: what the static blocks were drawn from. */
  floor: number[][] = [];
  /** Called with the height map made and nothing drawn yet: where the episode chooses `gather` and `mine`. */
  plan?: () => void;
  /** Cells that are ore, as `x,y,z`: lit rock the miner's cut uncovers. A value of 2 is the deep one. */
  ore = new Map<string, number>();
  /** The instance of each ore cell that is drawn, for the episode to light. */
  veins: { index: number; kind: number; x: number; y: number; z: number }[] = [];
  emit!: THREE.InstancedBufferAttribute;
  private rock = voxelMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.02 }, this.uniforms);

  constructor() {
    super(WIDTH, { types: {}, getTypeAt: () => 'rock' }, { seed: 31, scale: 1, magnitude: 1, offset: 0 });
  }

  /** The ground's height at a point, before it is cut into blocks. Below 0 is open space. */
  surface(x: number, z: number): number {
    const d = Math.hypot(x - CENTRE, z - CENTRE);
    if (d >= DISC) return -1;
    const n = (s: number, ox = 0) => this.simplex.noise((x + ox) / s, (z - ox) / s);
    const ball = Math.sqrt(SPHERE * SPHERE - d * d) - (SPHERE - DOME);
    // Flat where the capsule lands, a ring of hills round it, lower rubble beyond.
    const ring = Math.exp(-(((d - 36) / 15) ** 2));
    const hills = step(9, 24, d) * (7.5 * n(44) + 3.6 * n(19, 40) + 1.2 * n(7, 90));
    const crest = ring * (5.5 + 6.5 * Math.abs(n(27, 200)));
    // A level floor where the capsule lands and the robot will stand.
    return lerp(DOME - 0.5, ball + hills + crest + 0.35 * n(5, 300), step(8, 13, d));
  }

  /** The smooth ground under the hills at a distance from the centre: what a hill is measured against. */
  ball(d: number): number {
    return Math.sqrt(Math.max(0, SPHERE * SPHERE - d * d)) - (SPHERE - DOME);
  }

  protected getHeightAt(x: number, z: number): number {
    return Math.max(0, Math.floor(this.surface(x + 0.5, z + 0.5)));
  }

  /** The top of the ground at a world position. */
  top(x: number, z: number): number {
    return this.heightMap[clamp(Math.floor(x), 0, WIDTH - 1)][clamp(Math.floor(z), 0, WIDTH - 1)];
  }

  private pickLoose(): Map<string, number> {
    const h = this.heightMap;
    const found: Loose[] = [];
    for (let x = 0; x < WIDTH; x++) {
      for (let z = 0; z < WIDTH; z++) {
        const d = Math.hypot(x + 0.5 - CENTRE, z + 0.5 - CENTRE);
        if (d < 17 || d > 66 || this.mine.has(`${x},${z}`)) continue;
        const rise = h[x][z] - this.ball(d);
        // 2.4 a layer against 1.5 of noise: a layer is never picked before the one above it.
        for (let l = 0; l < 5 && h[x][z] - l > 2; l++) {
          found.push({ x, y: h[x][z] - l, z, use: 'gather', score: rise - l * 2.4 + 1.5 * hash3(x, l, z) });
        }
      }
    }
    found.sort((a, b) => b.score - a.score || a.x - b.x || a.z - b.z || a.y - b.y);
    this.loose = found.slice(0, this.gather);
    for (const [key, layers] of this.mine) {
      const [x, z] = key.split(',').map(Number);
      for (let l = 0; l < layers; l++) this.loose.push({ x, y: h[x][z] - l, z, use: 'mine', score: 0 });
    }
    const removed = new Map<string, number>();
    for (const b of this.loose) removed.set(`${b.x},${b.z}`, (removed.get(`${b.x},${b.z}`) ?? 0) + 1);
    return removed;
  }

  /**
   * Makes the ground Bullet collides with match the picture: the hills as generated, then with the
   * gathered blocks gone, then with each mined block gone as it is cut (`heightMap` is the engine's).
   */
  lower(x: number, z: number, by: number) {
    this.heightMap[x][z] -= by;
    this.restream();
  }

  /** Forgets where the streamed collision was last built, as the engine's own `generate()` does. */
  restream() {
    (this as unknown as { lastCell: object }).lastCell = {};
  }

  generateMeshes() {
    this.plan?.();
    const h = this.heightMap;
    const removed = this.pickLoose();
    this.floor = h.map((col, x) => col.map((top, z) => top - (removed.get(`${x},${z}`) ?? 0)));
    const inside = (x: number, z: number) => Math.hypot(x + 0.5 - CENTRE, z + 0.5 - CENTRE) < DISC;
    const floorAt = (x: number, z: number) => (x >= 0 && z >= 0 && x < WIDTH && z < WIDTH && inside(x, z) ? this.floor[x][z] : -1);
    const still: [number, number, number][] = [];
    for (let x = 0; x < WIDTH; x++) {
      for (let z = 0; z < WIDTH; z++) {
        if (!inside(x, z)) continue;
        const top = this.floor[x][z];
        const low = Math.min(floorAt(x - 1, z), floorAt(x + 1, z), floorAt(x, z - 1), floorAt(x, z + 1));
        for (let y = top; y > Math.max(0, Math.min(top - 1, low)); y--) still.push([x, y, z]);
      }
    }
    const count = this.loose.length + still.length;
    this.mesh = new THREE.InstancedMesh(cube(1, 0.055), this.rock, count);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false; // loose blocks fly far from where the bounds were taken
    ({ glow: this.glow, emit: this.emit } = voxelAttributes(this.mesh, count));
    this.emit.setUsage(THREE.DynamicDrawUsage);
    const m = new THREE.Matrix4();
    const colour = new THREE.Color();
    const paint = (i: number, x: number, y: number, z: number, cut: boolean) => {
      m.setPosition(x + 0.5, y - 0.5, z + 0.5);
      this.mesh.setMatrixAt(i, m);
      this.mesh.setColorAt(i, this.colourOf(x, y, z, cut, colour));
    };
    this.loose.forEach((b, i) => paint(i, b.x, b.y, b.z, false));
    still.forEach(([x, y, z], k) => {
      const index = this.loose.length + k;
      paint(index, x, y, z, h[x][z] !== this.floor[x][z] && y === this.floor[x][z]);
      const kind = this.ore.get(`${x},${y},${z}`);
      if (!kind) return;
      this.veins.push({ index, kind, x, y, z });
      this.mesh.setColorAt(index, colour.setRGB(0.03, 0.07, 0.085));

    });
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.three.clear();
    this.three.add(this.mesh);
  }

  /** Regolith greys, lighter on the crests; rock the story uncovers is darker and a little warm. */
  protected colourOf(x: number, y: number, z: number, cut: boolean, out: THREE.Color): THREE.Color {
    const d = Math.hypot(x + 0.5 - CENTRE, z + 0.5 - CENTRE);
    const rise = clamp((y - this.ball(d)) / 16, -0.2, 1);
    const tone = this.simplex.noise(x / 23 + 9, z / 23 - 4);
    let v = 0.30 + 0.13 * hash3(x, y, z) + 0.12 * rise + 0.05 * tone;
    if (hash3(z, x, y + 7) > 0.93) v *= 0.62; // a darker stone now and then
    if (cut) v *= 0.66;
    const warm = 0.5 + 0.5 * this.simplex.noise(x / 61 - 20, z / 61 + 33);
    return out.setRGB(v * (0.96 + 0.07 * warm + (cut ? 0.05 : 0)), v * 0.975, v * (1.03 - 0.08 * warm));
  }

  dispose() {
    if (this.disposed) return;
    this.rock.dispose();
    super.dispose();
  }
}
