// The gathering, as one function of time: each loose block of the asteroid lifts off its hill and
// spirals up into the crown turning over the core, where it splits into eight refined voxels; each
// of those waits there, then spirals down the core's column to its slot in the robot or the sign.
// Authored motion, written here; nothing in it is simulated. Blocks with no slot to fill stay in the
// crown until `release`, when the episode hands them to Bullet.
import * as THREE from 'three';

import type { Asteroid } from './asteroid';
import { clamp, decay, easeInOut, hash3, lerp, rng, smooth } from './math';
import { ARMOUR, CYAN_TRIM, HULL, JOINT, PINK_TRIM, type Robot, V } from './robot';
import type { SignCell } from './sign';
import { CYAN, cube, glowUniforms, PINK, voxelAttributes, voxelMaterial } from './voxels';

export type SwarmTimes = {
  /** The first block trembles; a few more follow from `trickle`; the hills let go from `flood` to `floodEnd`. */
  first: number;
  trickle: number;
  flood: number;
  floodEnd: number;
  /** The first and the last voxel of the robot lock home; then the sign's. */
  build: number;
  built: number;
  sign: number;
  signed: number;
  /** The vortex lets go of what it did not use. */
  release: number;
  /** Seconds per beat: detachments and locks land on it. */
  beat: number;
};

type Block = {
  loose: number; // index in asteroid.loose, and its instance in asteroid.mesh
  t0: number;
  lift: number;
  arrive: number;
  refine: number; // Infinity for a block with no slot to feed
  r0: number;
  a0: number;
  y0: number;
  swing: number; // radians turned on the way in
  ring: number; // the radius of its lane in the crown
  height: number;
  phase: number;
  axis: THREE.Vector3;
  spin: number;
};

type Bit = {
  block: number;
  corner: THREE.Vector3;
  go: number;
  lock: number;
  mat: number;
  tone: number;
  robot: number; // the robot voxel it becomes, or -1 for a cell of the sign
  at: THREE.Vector3; // a sign cell's place in the world
  cell?: SignCell;
  scale: number;
};

const FLIGHT = 1.5;
const LIFT = 1.15;
/** The crown: where it floats over the ground, how thick it is, and its inner and outer edge. */
const CROWN = { y: 15.5, h: 8.5, r0: 5.2, r1: 11.5 };
export const TINTS: Record<number, number> = { [HULL]: 0x363c4c, [ARMOUR]: 0xa4abba, [JOINT]: 0x0c0d11, [PINK_TRIM]: 0x30101f, [CYAN_TRIM]: 0x0d2a33 };

const p = new THREE.Vector3();
const p2 = new THREE.Vector3();
const s = new THREE.Vector3();
const quat = new THREE.Quaternion();
const quat2 = new THREE.Quaternion();
const mat4 = new THREE.Matrix4();
const colour = new THREE.Color();
const ROCK = new THREE.Color(0x77797f);
const IDENTITY = new THREE.Quaternion();

export class Swarm {
  readonly bits: THREE.InstancedMesh;
  readonly uniforms = glowUniforms(V / 2);
  readonly blocks: Block[] = [];
  /** The blocks nothing is built from: the episode drops them as rigid bodies at `release`. */
  readonly spare: number[] = [];
  private list: Bit[] = [];
  private glow: THREE.InstancedBufferAttribute;
  private emit: THREE.InstancedBufferAttribute;
  private tint: THREE.Color[];
  /** The point the vortex turns about: the core's column, on the ground. */
  readonly centre = new THREE.Vector3();
  /** How lit the swarm's edges are, 0 to 1, on top of each piece's own state: the beat's pulse. */
  pulse = 0;
  /** How bright the robot's trim is: dim while it is built, full once it wakes. */
  power = 1;
  private windings: Float64Array;

  constructor(
    private asteroid: Asteroid,
    private robot: Robot,
    private sign: { cells: SignCell[]; place: (cell: SignCell, out: THREE.Vector3) => void; scale: number },
    private t: SwarmTimes,
    centre: THREE.Vector3,
    seconds: number,
  ) {
    this.centre.copy(centre);
    this.windings = new Float64Array(Math.ceil(seconds * 60) + 2);
    for (let i = 1; i < this.windings.length; i++) this.windings[i] = this.windings[i - 1] + (this.wind((i - 0.5) / 60)) / 60;
    const random = rng(46);
    const gather = asteroid.loose.map((b, i) => ({ b, i })).filter(({ b }) => b.use === 'gather');

    // Near hills go before far ones, in arms that sweep round the basin; the very first block is the
    // crest nearest the hero direction, alone.
    const keyed = gather.map(({ b, i }) => {
      const dx = b.x + 0.5 - centre.x;
      const dz = b.z + 0.5 - centre.z;
      const d = Math.hypot(dx, dz);
      const a = Math.atan2(dz, dx);
      const arm = (((a / (Math.PI * 2)) * 3 + d / 46) % 1 + 1) % 1;
      const depth = asteroid.heightMap[b.x][b.z] - b.y;
      return { i, d, a, y: b.y, key: 0.55 * clamp((d - 17) / 50) + 0.3 * arm + 0.12 * depth + 0.06 * random() };
    });
    keyed.sort((u, v) => u.key - v.key);
    const hero = keyed.reduce((best, k) => (k.d < 30 && k.y - k.d * 0.15 > best.y - best.d * 0.15 ? k : best), keyed[0]);
    keyed.splice(keyed.indexOf(hero), 1);
    keyed.unshift(hero);

    const few = 26;
    keyed.forEach((k, j) => {
      let t0: number;
      if (j === 0) t0 = t.first;
      else if (j <= few) t0 = lerp(t.trickle, t.flood, ((j - 1) / few) ** 0.62);
      else t0 = lerp(t.flood, t.floodEnd, ((j - few) / (keyed.length - few)) ** 0.9);
      // Onto the beat, loosely: the hills shed in waves.
      if (j > 0) t0 = Math.round(t0 / (t.beat / 2)) * (t.beat / 2) + (random() - 0.5) * 0.16;
      const travel = 1.7 + k.d / 21 + random() * 0.5;
      const lane = random();
      this.blocks.push({
        loose: k.i,
        t0,
        lift: 1.6 + 2.6 * random(),
        arrive: t0 + LIFT + travel,
        refine: Infinity,
        r0: k.d,
        a0: k.a,
        y0: k.y - 0.5,
        swing: 0,
        ring: CROWN.r0 + (CROWN.r1 - CROWN.r0) * lane,
        height: CROWN.y + CROWN.h * random(),
        phase: random() * Math.PI * 2,
        axis: new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(),
        spin: 0.6 + 1.6 * random(),
      });
    });
    for (const b of this.blocks) b.swing = (this.rate(b, b.arrive) * (b.arrive - b.t0 - LIFT)) / 2;

    // Slots in the order they lock: the robot from the feet up, then the sign's cells left to right.
    const slots: Omit<Bit, 'block' | 'corner' | 'go'>[] = robot.voxels
      .map((v, i) => ({ v, i }))
      .sort((u, v) => u.v.rank - v.v.rank)
      .map(({ v, i }) => ({ lock: lerp(t.build, t.built, v.rank ** 0.92), mat: v.mat, tone: 1, robot: i, at: new THREE.Vector3(), scale: 1 }));
    const cells = [...sign.cells].sort((u, v) => u.col + u.row * 0.01 - (v.col + v.row * 0.01));
    cells.forEach((cell, n) => {
      const at = new THREE.Vector3();
      sign.place(cell, at);
      slots.push({ lock: lerp(t.sign, t.signed, n / (cells.length - 1)), mat: cell.mat, tone: cell.tone, robot: -1, at, cell, scale: sign.scale });
    });

    const fed = Math.ceil(slots.length / 8);
    if (fed > this.blocks.length) throw new Error(`the story needs ${fed} blocks, the asteroid loosens ${this.blocks.length}`);
    // The sign is fed by the last blocks to arrive, the robot by the first.
    slots.forEach((slot, n) => {
      const j = Math.floor(n / 8);
      const block = this.blocks[j];
      const k = n % 8;
      const go = Math.max(slot.lock - FLIGHT, block.arrive + 1.6);
      this.list.push({ ...slot, block: j, corner: new THREE.Vector3(k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1), go, lock: go + FLIGHT });
    });
    for (let j = 0; j < this.blocks.length; j++) {
      if (j >= fed) {
        this.spare.push(j);
        continue;
      }
      const first = Math.min(...this.list.slice(j * 8, j * 8 + 8).map((b) => b.go));
      this.blocks[j].refine = Math.min(this.blocks[j].arrive + 1.1 + 2.2 * hash3(j, 3, 9), first - 0.4);
    }

    const count = this.list.length;
    this.uniforms.uGlowColor.value.copy(CYAN);
    this.bits = new THREE.InstancedMesh(cube(V, 0.09), voxelMaterial({ color: 0xffffff, roughness: 0.52, metalness: 0.28 }, this.uniforms), count);
    this.bits.castShadow = this.bits.receiveShadow = true;
    this.bits.frustumCulled = false;
    this.bits.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    ({ glow: this.glow, emit: this.emit } = voxelAttributes(this.bits, count));
    this.emit.setUsage(THREE.DynamicDrawUsage);
    this.tint = this.list.map((b, n) => {
      const c = new THREE.Color(TINTS[b.mat]);
      // No two plates quite the same shade.
      return c.multiplyScalar(0.9 + 0.2 * hash3(n, 5, 1));
    });
    mat4.makeScale(0, 0, 0);
    for (let n = 0; n < count; n++) {
      this.bits.setMatrixAt(n, mat4);
      this.bits.setColorAt(n, ROCK);
    }
  }

  /** Moves the vortex's column, and the sign with it: the capsule rests where the landing left it. */
  locate(centre: THREE.Vector3) {
    this.centre.copy(centre);
    for (const b of this.blocks) {
      const rest = this.asteroid.loose[b.loose];
      b.r0 = Math.hypot(rest.x + 0.5 - centre.x, rest.z + 0.5 - centre.z);
      b.a0 = Math.atan2(rest.z + 0.5 - centre.z, rest.x + 0.5 - centre.x);
    }
    for (const bit of this.list) if (bit.cell) this.sign.place(bit.cell, bit.at);
  }

  /** The first block to leave its hill, where it rests. */
  hero(out: THREE.Vector3): THREE.Vector3 {
    const rest = this.asteroid.loose[this.blocks[0].loose];
    return out.set(rest.x + 0.5, rest.y - 0.5, rest.z + 0.5);
  }

  /** When the last piece is home. */
  get done(): number {
    return Math.max(...this.list.map((b) => b.lock));
  }

  /** How fast the vortex turns at time `t`: it winds up through the gathering and eases once the robot stands. */
  private wind(t: number): number {
    const up = smooth((t - this.t.flood) / (this.t.build - this.t.flood + 4));
    const down = smooth((t - this.t.built + 2) / 6);
    return 0.75 + 1.05 * up - 1.5 * down;
  }

  /** How fast a lane of the crown turns, as a factor of `wind`: the inside laps the outside. */
  private gear(b: Block): number {
    return 1.9 * (8 / b.ring) ** 0.7;
  }

  /** A block's angular speed in its lane at time `t`, radians a second. */
  private rate(b: Block, t: number): number {
    return this.gear(b) * this.wind(t);
  }

  /** The angle the crown has turned for a lane between two times: `rate` integrated, from the table. */
  private turned(b: Block, from: number, to: number): number {
    return this.gear(b) * (this.wound(to) - this.wound(from));
  }

  /** The integral of `wind` from 0 to `t`, read from a table at the film's own 1/60 s step. */
  private wound(t: number): number {
    const f = clamp(t * 60, 0, this.windings.length - 1.001);
    const i = Math.floor(f);
    return lerp(this.windings[i], this.windings[i + 1], f - i);
  }

  /** Where a block's lane is at time `t` (at or after its arrival), offset by a child's own drift. */
  private orbit(b: Block, t: number, out: THREE.Vector3, da = 0, dr = 0, dy = 0): THREE.Vector3 {
    const y = b.height + 0.9 * Math.sin(t * 0.8 + b.phase) + dy;
    const r = b.ring + dr;
    const a = b.a0 + b.swing + this.turned(b, b.arrive, t) + da;
    return out.set(this.centre.x + Math.cos(a) * r, this.centre.y + y, this.centre.z + Math.sin(a) * r);
  }

  /** A block's place and turn at time `t`, from its hill to its lane. Returns how lit its edges are. */
  private fly(b: Block, t: number, out: THREE.Vector3, turn: THREE.Quaternion): number {
    const rest = this.asteroid.loose[b.loose];
    if (t < b.t0 - 0.55) {
      out.set(rest.x + 0.5, rest.y - 0.5, rest.z + 0.5);
      turn.identity();
      return 0;
    }
    const age = t - b.t0;
    turn.setFromAxisAngle(b.axis, Math.max(0, age) * b.spin * smooth(age / 1.5));
    if (age < 0) {
      // Claimed: its edges light and it shivers in its socket.
      const u = 1 + age / 0.55;
      out.set(rest.x + 0.5 + 0.035 * u * Math.sin(t * 61), rest.y - 0.5 + 0.03 * u * Math.sin(t * 47 + 1), rest.z + 0.5 + 0.035 * u * Math.sin(t * 53 + 2));
      return u;
    }
    if (age < LIFT) {
      const u = age / LIFT;
      out.set(rest.x + 0.5, rest.y - 0.5 + b.lift * (1 - (1 - u) ** 2.4), rest.z + 0.5);
      return 1;
    }
    if (t < b.arrive) {
      const u = (age - LIFT) / (b.arrive - b.t0 - LIFT);
      this.orbit(b, b.arrive, p2);
      const yEnd = p2.y;
      const rEnd = Math.hypot(p2.x - this.centre.x, p2.z - this.centre.z);
      const r = lerp(b.r0, rEnd, easeInOut(u));
      const a = b.a0 + b.swing * u * u;
      const y = lerp(b.y0 + b.lift, yEnd, smooth(u)) + 2.2 * Math.sin(Math.PI * u) * (1 - u * 0.5);
      out.set(this.centre.x + Math.cos(a) * r, y, this.centre.z + Math.sin(a) * r);
      return 0.7;
    }
    this.orbit(b, t, out);
    return 0.4;
  }

  /** A spare block's place, turn and velocity at time `t`: what the episode gives Bullet at `release`. */
  spareState(j: number, t: number, pos: THREE.Vector3, turn: THREE.Quaternion, velocity: THREE.Vector3) {
    const b = this.blocks[j];
    this.fly(b, t - 1 / 60, velocity, turn);
    this.fly(b, t, pos, turn);
    velocity.subVectors(pos, velocity).multiplyScalar(60);
  }

  /** Puts every block and every voxel where it is at time `t`. Call it after the robot has been posed. */
  update(t: number) {
    const { mesh, glow } = this.asteroid;
    const pulse = this.pulse;
    this.blocks.forEach((b) => {
      const spare = b.refine === Infinity;
      let lit = this.fly(b, t, p, quat);
      let size = 1;
      if (spare && t >= this.t.release) size = 0;
      if (!spare && t >= b.refine) {
        size = 0;
        lit = 0;
      } else if (!spare && t > b.refine - 0.22) lit = 1.6; // a flash as it splits
      mesh.setMatrixAt(b.loose, mat4.compose(p, quat, s.setScalar(size)));
      glow.setX(b.loose, lit * (0.8 + 0.5 * pulse));
    });
    mesh.instanceMatrix.needsUpdate = true;
    glow.needsUpdate = true;

    this.list.forEach((bit, n) => {
      const b = this.blocks[bit.block];
      if (t < b.refine) {
        this.bits.setMatrixAt(n, mat4.makeScale(0, 0, 0));
        return;
      }
      const since = t - b.refine;
      const spread = 1 - Math.exp(-since / 1.2);
      const c = bit.corner;
      const drift = hash3(n, 2, 8);
      // Out of the block's own corners first, then adrift in the crown, a little inside its block's lane.
      const [da, dr, dy] = [c.x * 0.16 * spread, (c.z * 0.6 - 1.4 * drift) * spread, c.y * 0.8 * spread];
      const wait = Math.min(t, bit.go);
      this.orbit(b, wait, p, da, dr, dy);
      quat.setFromAxisAngle(b.axis, (wait - b.t0) * b.spin);
      p.add(p2.copy(c).multiplyScalar(0.25 * (1 - smooth(since / 0.6))).applyQuaternion(quat));
      let size = lerp(0.5 / V, bit.scale, smooth(since / 0.7));
      let lit = 0.3 + 1.6 * decay(since / 0.5);
      let refined = 0.35 * smooth(since / 1.5);
      let flash = 0;
      if (t >= bit.go) {
        const u = clamp((t - bit.go) / FLIGHT);
        if (bit.robot >= 0) {
          this.robot.slot(bit.robot, p2);
          quat2.copy(this.robot.partQuat[this.robot.voxels[bit.robot].part]);
        } else {
          p2.copy(bit.at);
          quat2.copy(IDENTITY);
        }
        // Down the core's column in a tightening spiral, then straight home.
        const r0 = Math.hypot(p.x - this.centre.x, p.z - this.centre.z);
        const a0 = Math.atan2(p.z - this.centre.z, p.x - this.centre.x);
        const e = smooth(u / 0.8);
        const r = lerp(r0, 2.6 + 1.2 * drift, e);
        const a = a0 + (this.rate(b, bit.go) * FLIGHT + 3.4) * u * (1 - 0.35 * u);
        p.set(this.centre.x + Math.cos(a) * r, lerp(p.y, p2.y + 0.6, e), this.centre.z + Math.sin(a) * r);
        p.lerp(p2, easeInOut((u - 0.5) / 0.5));
        quat.slerp(quat2, smooth((u - 0.4) / 0.6));
        size = bit.scale;
        refined = lerp(0.35, 1, smooth(u * 1.4));
        lit = u < 1 ? 0.9 : 0;
        flash = u < 1 ? 0 : decay((t - bit.lock) / 0.5, 3.2);
      }
      this.bits.setMatrixAt(n, mat4.compose(p, quat, s.setScalar(size)));
      this.bits.setColorAt(n, colour.copy(ROCK).lerp(this.tint[n], refined));
      this.glow.setX(n, lit * (0.8 + 0.6 * pulse));
      // A voxel flashes the seed's pink as it locks; trim then comes on, and breathes with the beat.
      const on = t >= bit.lock ? smooth((t - bit.lock) / 0.5) * bit.tone * (bit.robot >= 0 ? (1.5 + 0.4 * pulse) * this.power : 1.25) : 0;
      const hue = bit.mat === PINK_TRIM ? PINK : bit.mat === CYAN_TRIM ? CYAN : null;
      this.emit.setXYZ(n, (hue ? hue.r * on : 0) + PINK.r * flash, (hue ? hue.g * on : 0) + PINK.g * flash, (hue ? hue.b * on : 0) + PINK.b * flash);
    });
    this.bits.instanceMatrix.needsUpdate = true;
    this.bits.instanceColor!.needsUpdate = true;
    this.glow.needsUpdate = true;
    this.emit.needsUpdate = true;
  }
}
