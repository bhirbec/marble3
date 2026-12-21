import * as THREE from 'three';

import { CORE_AT, CYAN, CYAN_TRIM, Core, PARTS, PINK, PINK_TRIM, REST, Robot, TINTS, V, cube, hash3, voxelAttributes, voxelMaterial, type Pose } from './seed';

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);
const colour = new THREE.Color();

/**
 * The Prospector as the film leaves it once built: every voxel of the robot's rig in its slot,
 * coloured as the swarm colours it, trim lit. `parts` keeps only some of it (the lance, for the
 * first-person view), drawn in the parts' own frames.
 */
export class RobotFigure {
  readonly robot = new Robot();
  readonly mesh: THREE.InstancedMesh;
  readonly core = new Core();
  readonly pose: Pose = { ...REST, armL: [...REST.armL], armR: [...REST.armR] };
  private emit: THREE.InstancedBufferAttribute;
  private list: number[];
  private local: boolean;

  constructor(parts?: (typeof PARTS)[number][]) {
    const keep = parts && new Set(parts.map((part) => PARTS.indexOf(part)));
    this.local = !!keep;
    this.list = this.robot.voxels.map((_, i) => i).filter((i) => !keep || keep.has(this.robot.voxels[i].part));
    const material = voxelMaterial({ color: 0xffffff, roughness: 0.52, metalness: 0.28 }, {
      uGlowColor: { value: CYAN.clone() },
      uHalf: { value: V / 2 },
      uScan: { value: new THREE.Vector4(0, 0, -1000, 1) },
      uScanColor: { value: CYAN.clone() },
      uScanGain: { value: 0 },
      uGrain: { value: 0 },
    });
    this.mesh = new THREE.InstancedMesh(cube(V, 0.09), material, this.list.length);
    this.mesh.castShadow = this.mesh.receiveShadow = !keep;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    ({ emit: this.emit } = voxelAttributes(this.mesh, this.list.length));
    this.list.forEach((i, n) => {
      const mat = this.robot.voxels[i].mat;
      this.mesh.setColorAt(n, colour.set(TINTS[mat]).multiplyScalar(0.9 + 0.2 * hash3(n, 5, 1)));
    });
    this.core.three.visible = !keep;
    this.update(0, 1);
  }

  /** Poses the rig with `pose`, places every voxel and lights the trim at `power` (1 is awake). */
  update(t: number, power: number) {
    this.robot.pose(this.pose);
    this.list.forEach((i, n) => {
      const v = this.robot.voxels[i];
      if (this.local) m.makeTranslation(v.x, v.y, v.z);
      else {
        this.robot.slot(i, p);
        m.compose(p, q.copy(this.robot.partQuat[v.part]), one);
      }
      this.mesh.setMatrixAt(n, m);
      const hue = v.mat === PINK_TRIM ? PINK : v.mat === CYAN_TRIM ? CYAN : null;
      const on = 1.5 * power;
      this.emit.setXYZ(n, hue ? hue.r * on : 0, hue ? hue.g * on : 0, hue ? hue.b * on : 0);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.emit.needsUpdate = true;
    if (this.core.three.visible) {
      this.robot.point('torso', CORE_AT, this.core.three.position);
      this.core.set(t, 0.55 + 0.2 * power, 3.5, 0.3 * power);
    }
  }

  /**
   * A robot standing at rest and alive: it breathes, its head turns slowly over the hills, the
   * lance drifts. `still` holds the first of those poses.
   */
  idle(t: number, still = false) {
    const s = still ? 0 : t;
    const pose = this.pose;
    pose.crouch = REST.crouch + 0.025 * Math.sin(s * 1.1);
    pose.lean = 0.015 * Math.sin(s * 1.1 + 0.6);
    pose.headYaw = 0.32 * Math.sin(s * 0.21) + 0.06 * Math.sin(s * 0.73);
    pose.headPitch = 0.05 + 0.06 * Math.sin(s * 0.37);
    pose.waist = 0.08 * Math.sin(s * 0.21 - 0.5);
    pose.armL = [0.12 + 0.04 * Math.sin(s * 1.1), 0.12, 0.3];
    pose.armR = [0.22 + 0.06 * Math.sin(s * 0.5), 0.14, 0.32 + 0.05 * Math.sin(s * 0.5 + 1)];
    this.update(t, 0.85 + 0.15 * Math.sin(s * 2.2));
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
