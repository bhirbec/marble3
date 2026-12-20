// The Prospector: the series' robot, drawn in code as shells of small voxels on a jointed rig.
// `voxels` are its slots (the assembly flies a cube into each); `pose()` moves the rig and `slot()`
// says where a voxel is. Its right forearm is the oversized mining lance: a prop, not a design.
import * as THREE from 'three';

import { hash3 } from './math';

/** The edge of one robot voxel, in world units. */
export const V = 0.2;

export const HULL = 0;
export const ARMOUR = 1;
export const PINK_TRIM = 2;
export const CYAN_TRIM = 3;
export const JOINT = 4;

export const PARTS = ['pelvis', 'torso', 'head', 'armL', 'foreL', 'armR', 'lance', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'] as const;
export type Part = (typeof PARTS)[number];
const id = Object.fromEntries(PARTS.map((p, i) => [p, i])) as Record<Part, number>;

/** The joints, in voxels from the ground between the feet. Right is -x: the robot faces +z. */
const HIP_Y = 33;
const HIP_X = 5;
const KNEE = 14;
const ANKLE = 15;
const NECK = 16;
const SHOULDER_X = 13;
const SHOULDER_Y = 12;
const ELBOW = 11;
/** Where the core sits in the chest, in torso voxels: the middle of the cavity. */
export const CORE_AT = new THREE.Vector3(0, 9, 4);
/** The lance's muzzle, in lance voxels. */
export const MUZZLE_AT = new THREE.Vector3(0, -25, 0);

export type Voxel = { part: number; x: number; y: number; z: number; mat: number; rank: number };

export type Pose = {
  /** Knees bent by this much, 0 to 1: the hips sink and the legs fold to keep the feet planted. */
  crouch: number;
  yaw: number;
  waist: number;
  lean: number;
  headYaw: number;
  headPitch: number;
  /** Shoulder pitch (forward is positive), shoulder roll (away from the body), elbow bend. */
  armL: [number, number, number];
  armR: [number, number, number];
};

export const REST: Pose = { crouch: 0.06, yaw: 0, waist: 0, lean: 0, headYaw: 0, headPitch: 0, armL: [0.05, 0.1, 0.18], armR: [0.05, 0.1, 0.1] };

type Fill = (x: number, y: number, z: number) => number | undefined;

/** The surface voxels of a filled shape, on integer cells of the box given: the inside is never seen. */
const shell = (part: number, box: [number, number, number, number, number, number], fill: Fill, out: Voxel[]) => {
  const [x0, x1, y0, y1, z0, z1] = box;
  const at = (x: number, y: number, z: number) => (x < x0 || x > x1 || y < y0 || y > y1 || z < z0 || z > z1 ? undefined : fill(x + 0.5, y + 0.5, z + 0.5));
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        const mat = at(x, y, z);
        if (mat === undefined) continue;
        const buried = [at(x - 1, y, z), at(x + 1, y, z), at(x, y - 1, z), at(x, y + 1, z), at(x, y, z - 1), at(x, y, z + 1)].every((m) => m !== undefined);
        if (!buried) out.push({ part, x: (x + 0.5) * V, y: (y + 0.5) * V, z: (z + 0.5) * V, mat, rank: 0 });
      }
    }
  }
};

const build = (): Voxel[] => {
  const out: Voxel[] = [];
  const mix = (a: number, b: number, u: number) => a + (b - a) * Math.min(1, Math.max(0, u));

  // Pelvis and waist, from the hip line up to the torso's joint.
  shell(id.pelvis, [-9, 8, -4, 6, -6, 5], (x, y, z) => {
    if (y > 2.6) return Math.hypot(x, z) < 4.3 ? (Math.floor(y) % 2 ? JOINT : HULL) : undefined;
    const half = mix(5.2, 8.2, (y + 4) / 6);
    if (Math.abs(x) > half || Math.abs(z) > 4.6 - (y < -2 ? 1 : 0)) return undefined;
    if (z > 3 && Math.abs(x) < 2.4) return ARMOUR;
    if (y > 1.4 && y < 2.6 && z > 3.4 && Math.abs(x) > 3 && Math.floor(Math.abs(x)) % 2 === 1) return PINK_TRIM;
    return HULL;
  }, out);

  // Torso: a wedge that widens to the shoulders, the core's round cavity in the chest, a pack on the back.
  shell(id.torso, [-12, 11, 0, 16, -11, 7], (x, y, z) => {
    const u = y / 15;
    const half = mix(5.4, 11.2, u * 1.25);
    const front = mix(4.2, 6.6, u * 1.4) - (y > 13.5 ? (y - 13.5) * 1.3 : 0);
    const back = -mix(4, 5.6, u * 1.4);
    const ring = Math.hypot(x - CORE_AT.x, y - CORE_AT.y);
    if (z < back) {
      // The pack, with two cooling slots.
      if (z < back - 4.4 || Math.abs(x) > 6.2 || y < 4 || y > 14.2) return undefined;
      if (z < back - 3.4 && Math.abs(Math.abs(x) - 3) < 1 && y > 6 && y < 12) return CYAN_TRIM;
      return z < back - 3.4 || y > 13.2 ? ARMOUR : HULL;
    }
    if (y > 15 || Math.abs(x) > half || z > front) return undefined;
    if (Math.abs(x) / half + Math.max(0, z) / front > 1.72) return undefined; // chamfered front corners
    if (ring < 3.5 && z > front - 3.2) return undefined;
    if (ring < 4.7 && z > front - 1.2) return PINK_TRIM;
    if (z > front - 1.3 && y > 5.2 && ring >= 4.7) return Math.abs(x) < 0.9 && y > 13 ? HULL : ARMOUR;
    if (y > 13.8 && Math.abs(x) > half - 3) return ARMOUR;
    if (y < 4.2 && z > front - 1.3 && Math.floor(y) % 2 === 0) return JOINT;
    return HULL;
  }, out);

  // Head: a low helmet, one visor slit, a crest and two aerials.
  shell(id.head, [-6, 5, 0, 12, -5, 5], (x, y, z) => {
    if (y < 1.6) return Math.hypot(x, z) < 2.4 ? JOINT : undefined;
    if (Math.abs(Math.abs(x) - 5) < 0.6 && Math.abs(z + 1) < 0.6 && y > 3.6 && y < 11.6) return y > 10.4 ? PINK_TRIM : HULL;
    if (Math.abs(x) < 0.6 && y >= 8.6 && y < 10.6 && z > -4 && z < 2 - (y - 8.6)) return ARMOUR;
    if (y > 8.6 || Math.abs(x) > 4.4 || z < -4.4 || z > 4.6) return undefined;
    if (Math.abs(x) + Math.abs(z) > 7.6 || (y > 7.4 && Math.abs(x) + Math.abs(z) > 6.6)) return undefined;
    if (z > 3.4 && y > 4.4 && y < 6.4 && Math.abs(x) < 3.9) return PINK_TRIM;
    if (z > 3.4 && y > 3.4 && y < 7.4) return JOINT;
    return y > 6.4 || z < -3.2 ? ARMOUR : HULL;
  }, out);

  const pauldron = (x: number, y: number, z: number, side: number) => {
    const d = Math.hypot((x - side * 1.6) / 5.4, (y - 1.2) / 4.6, z / 5.8);
    if (d > 1 || y < -1.6) return undefined;
    if (Math.abs(z) < 0.9 && y > 1) return PINK_TRIM;
    return ARMOUR;
  };
  const upperArm = (x: number, y: number, z: number, side: number) => {
    const cap = pauldron(x, y, z, side);
    if (cap !== undefined) return cap;
    if (y < -ELBOW - 2.6) return undefined;
    if (y < -ELBOW + 2.4) return Math.hypot(x, y + ELBOW, z) < 3.1 ? JOINT : undefined;
    if (Math.abs(x) >= 2.6 || Math.abs(z) >= 2.6 || y >= 0) return undefined;
    return side * x > 1.6 && y < -4.4 && y > -ELBOW + 3.4 ? ARMOUR : HULL;
  };
  shell(id.armL, [-5, 8, -14, 6, -6, 5], (x, y, z) => upperArm(x, y, z, 1), out);
  shell(id.armR, [-9, 4, -14, 6, -6, 5], (x, y, z) => upperArm(x, y, z, -1), out);

  // Left forearm: a gauntlet and a three-fingered claw.
  shell(id.foreL, [-4, 3, -18, 0, -4, 3], (x, y, z) => {
    if (y > -1.4) return undefined;
    if (y > -11.6) {
      const half = mix(2.4, 3.4, (-y - 1.4) / 8);
      if (Math.abs(x) > half || Math.abs(z) > half) return undefined;
      if (x > half - 1.2 && y < -3) return Math.abs(z) < 0.8 ? PINK_TRIM : ARMOUR;
      return HULL;
    }
    if (y > -13) return Math.abs(x) < 2.6 && Math.abs(z) < 2.6 ? JOINT : undefined;
    const finger = Math.abs(x) < 0.8 && Math.abs(Math.abs(z) - 2) < 0.9;
    const thumb = Math.abs(z) < 0.8 && x < -1.2 && x > -2.8;
    return (finger || thumb) && y > -17.2 ? HULL : undefined;
  }, out);

  // The lance: a breech, a ribbed barrel twice the length of the other forearm, a flared lit muzzle.
  shell(id.lance, [-7, 6, -26, 2, -7, 6], (x, y, z) => {
    const r = Math.hypot(x, z);
    if (y > 1.4) return undefined;
    if (y > -7.4) {
      if (Math.max(Math.abs(x), Math.abs(z)) > 5.4 || Math.abs(x) + Math.abs(z) > 8.6) return undefined;
      if (y < -2 && y > -6 && Math.max(Math.abs(x), Math.abs(z)) > 4.4 && Math.min(Math.abs(x), Math.abs(z)) < 1.4) return CYAN_TRIM;
      return y > -1 || y < -6.4 ? ARMOUR : HULL;
    }
    if (y > -21.4) {
      const rail = Math.max(Math.abs(x), Math.abs(z)) < 5.6 && Math.min(Math.abs(x), Math.abs(z)) < 1 && r > 3.6;
      if (rail) return Math.floor(-y) % 4 === 1 ? CYAN_TRIM : ARMOUR;
      if (r > 3.7) return undefined;
      return Math.floor(-y) % 4 === 1 ? JOINT : HULL;
    }
    if (r > 5.6 || y < -25.4) return undefined;
    if (r < 2.7) return y < -22.6 ? undefined : CYAN_TRIM; // the bore, lit from inside
    return y < -24.4 ? CYAN_TRIM : ARMOUR;
  }, out);

  for (const [side, thigh, shin, foot] of [[1, id.thighL, id.shinL, id.footL], [-1, id.thighR, id.shinR, id.footR]] as const) {
    shell(thigh, [-5, 4, -KNEE - 4, 1, -5, 5], (x, y, z) => {
      if (y < -KNEE + 2.4) return Math.hypot(x, y + KNEE, z) < 3.5 ? JOINT : undefined;
      if (y > 0.6) return undefined;
      const half = mix(3.6, 2.9, -y / (KNEE - 2));
      if (Math.abs(x) > half || z > half + 0.6 || z < -half) return undefined;
      // A plate down the front and one on the outside: the legs must read against a black sky.
      if (z > half - 0.4 && y < -1.6 && y > -KNEE + 3.4) return Math.abs(x) < 0.8 ? PINK_TRIM : ARMOUR;
      if (side * x > half - 1 && y < -2.6 && y > -KNEE + 4.4) return ARMOUR;
      return HULL;
    }, out);
    shell(shin, [-5, 4, -ANKLE - 1, -2, -6, 5], (x, y, z) => {
      if (y > -2.4 || y < -ANKLE + 0.4) return undefined;
      const u = (-y - 2.4) / (ANKLE - 3);
      const half = mix(3.1, 2.5, u) + (u > 0.8 ? (u - 0.8) * 5 : 0);
      const calf = -half - 1.6 * Math.sin(Math.PI * Math.min(1, u * 1.4));
      if (Math.abs(x) > half || z > half + 0.8 || z < calf) return undefined;
      if (z > half - 0.4) return Math.abs(x) < 0.8 && u < 0.85 ? PINK_TRIM : ARMOUR;
      return side * x > half - 1 && u > 0.2 && u < 0.7 ? ARMOUR : HULL;
    }, out);
    shell(foot, [-5, 4, -4, 0, -5, 8], (x, y, z) => {
      if (y > -0.4) return Math.hypot(x, z) < 2.6 ? JOINT : undefined;
      const toe = 7.6 - (y > -2.2 ? (y + 2.2) * 2.2 : 0);
      if (Math.abs(x) > 3.7 || z < -4.2 || z > toe) return undefined;
      if (y < -3) return JOINT;
      return z > 2.6 ? ARMOUR : HULL;
    }, out);
  }
  return out;
};

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const q = new THREE.Quaternion();
const m = new THREE.Matrix4();

export class Robot {
  readonly voxels = build();
  /** Each part's world matrix, as `pose()` left it. */
  readonly parts = PARTS.map(() => new THREE.Matrix4());
  readonly partQuat = PARTS.map(() => new THREE.Quaternion());
  /** The world position of the feet's midpoint, and the robot's heading. */
  readonly base = new THREE.Vector3();

  constructor() {
    // Build order: feet first, then up the legs and the body, the arms, the lance, the head last.
    const stage: Record<Part, number> = { footL: 0, footR: 0, shinL: 1, shinR: 1, thighL: 2, thighR: 2, pelvis: 3, torso: 4, armL: 5, armR: 5, foreL: 6, lance: 6.4, head: 7.6 };
    this.pose(REST);
    const p = new THREE.Vector3();
    const key = this.voxels.map((v, i) => {
      this.slot(i, p);
      return stage[PARTS[v.part]] + p.y / 14 + 0.25 * hash3(i, 7, 13);
    });
    const order = key.map((_, i) => i).sort((a, b) => key[a] - key[b]);
    order.forEach((i, rank) => (this.voxels[i].rank = rank / (order.length - 1)));
  }

  private joint(part: Part, parent: THREE.Matrix4, x: number, y: number, z: number, turns: [THREE.Vector3, number][]) {
    const out = this.parts[id[part]];
    out.copy(parent).multiply(m.makeTranslation(x * V, y * V, z * V));
    for (const [axis, angle] of turns) out.multiply(m.makeRotationFromQuaternion(q.setFromAxisAngle(axis, angle)));
    this.partQuat[id[part]].setFromRotationMatrix(out);
    return out;
  }

  pose(p: Pose) {
    const bend = p.crouch * 1.1; // each of hip, knee and ankle folds so the foot stays flat and under the hip
    const drop = (KNEE + ANKLE) * (1 - Math.cos(bend));
    const root = new THREE.Matrix4().makeTranslation(this.base.x, this.base.y, this.base.z).multiply(m.makeRotationY(p.yaw));
    const pelvis = this.joint('pelvis', root, 0, HIP_Y + 4 - drop, 0, []);
    const torso = this.joint('torso', pelvis, 0, 7, 0, [[Y, p.waist], [X, p.lean]]);
    this.joint('head', torso, 0, NECK, 0, [[Y, p.headYaw], [X, p.headPitch]]);
    const armL = this.joint('armL', torso, SHOULDER_X, SHOULDER_Y, 0, [[X, -p.armL[0]], [Z, p.armL[1]]]);
    this.joint('foreL', armL, 0, -ELBOW, 0, [[X, -p.armL[2]]]);
    const armR = this.joint('armR', torso, -SHOULDER_X, SHOULDER_Y, 0, [[X, -p.armR[0]], [Z, -p.armR[1]]]);
    this.joint('lance', armR, 0, -ELBOW, 0, [[X, -p.armR[2]]]);
    for (const [side, thigh, shin, foot] of [[1, 'thighL', 'shinL', 'footL'], [-1, 'thighR', 'shinR', 'footR']] as const) {
      const t = this.joint(thigh, pelvis, side * HIP_X, -4, 0, [[X, -bend]]);
      const s = this.joint(shin, t, 0, -KNEE, 0, [[X, 2 * bend]]);
      this.joint(foot, s, 0, -ANKLE, 0, [[X, -bend]]);
    }
  }

  /** Where voxel `i` is in the world, in the pose last set. */
  slot(i: number, out: THREE.Vector3): THREE.Vector3 {
    const v = this.voxels[i];
    return out.set(v.x, v.y, v.z).applyMatrix4(this.parts[v.part]);
  }

  /** A point given in a part's voxels, in the world. */
  point(part: Part, at: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(at).multiplyScalar(V).applyMatrix4(this.parts[id[part]]);
  }

  /** The world direction of a part's own axis. */
  axis(part: Part, local: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(local).applyQuaternion(this.partQuat[id[part]]);
  }
}
