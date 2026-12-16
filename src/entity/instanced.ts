import * as THREE from 'three';

import { GraphicEntity } from './graphic';
import type { PhysicEntity } from './physic';

export interface InstancedBatchOptions {
  /** Drawn once per instance. The batch disposes it with itself unless `disposeGeometry` is false. */
  geometry: THREE.BufferGeometry;
  /** Shared by every instance and never disposed by the batch. It must support instancing, as Three's built-in materials do. */
  material: THREE.Material | THREE.Material[];
  /** Instances the GPU buffer holds before it has to grow. Default 16; it doubles when full. */
  capacity?: number;
  /** Default true. */
  castShadow?: boolean;
  /** Default true. */
  receiveShadow?: boolean;
  /** Default true. False when the geometry is also used elsewhere and is freed by its owner. */
  disposeGeometry?: boolean;
}

/** Where an instance starts. Parts left out are the origin, unrotated, scale 1 and shown. */
export interface InstancePose {
  position?: THREE.Vector3Like;
  quaternion?: THREE.QuaternionLike;
  scale?: THREE.Vector3Like;
  visible?: boolean;
}

const meshBatches = new WeakMap<THREE.InstancedMesh, InstancedBatch>();
const scratchMatrix = new THREE.Matrix4();
const scratchSlot = new Float32Array(16);

/**
 * One object drawn by an `InstancedBatch`: a handle that keeps its identity while the batch
 * reorders its slots. Its `index` is the slot a raycast hit reports as `instanceId`, and changes
 * when another instance is hidden or removed.
 */
export class BatchInstance {
  /** The `PhysicEntity` this instance draws, when it was built with `batch`. */
  readonly entity?: PhysicEntity;
  /** @internal Slot in the batch; -1 once removed. */
  slot = -1;
  private readonly position = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3(1, 1, 1);

  constructor(readonly batch: InstancedBatch, pose: InstancePose, entity?: PhysicEntity) {
    this.entity = entity;
    if (pose.position) this.position.copy(pose.position);
    if (pose.quaternion) this.quaternion.copy(pose.quaternion);
    if (pose.scale) this.scale.copy(pose.scale);
  }

  /** The slot it is drawn from, as in a raycast hit's `instanceId`; -1 once removed. */
  get index(): number {
    return this.slot;
  }

  get removed(): boolean {
    return this.slot < 0;
  }

  /** Hidden instances are not drawn, cast no shadow, are not hit by raycasts and leave the bounds. */
  get visible(): boolean {
    return this.slot >= 0 && this.slot < this.batch.visibleCount;
  }

  /** For an entity's instance this is `entity.three.visible`, which also hides the group's children. */
  set visible(visible: boolean) {
    if (this.entity) this.entity.three.visible = visible;
    else this.batch.setVisible(this, visible);
  }

  /** Moves and turns it, keeping its scale. */
  setPose(position: THREE.Vector3Like, quaternion: THREE.QuaternionLike): void {
    this.position.copy(position);
    this.quaternion.copy(quaternion);
    this.batch.write(this);
  }

  setTransform(position: THREE.Vector3Like, quaternion: THREE.QuaternionLike, scale: THREE.Vector3Like): void {
    this.scale.copy(scale);
    this.setPose(position, quaternion);
  }

  getPosition(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.position);
  }

  getQuaternion(target: THREE.Quaternion): THREE.Quaternion {
    return target.copy(this.quaternion);
  }

  getScale(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.scale);
  }

  /** Its matrix in the batch's frame, as the GPU draws it. */
  getMatrix(target: THREE.Matrix4): THREE.Matrix4 {
    return target.compose(this.position, this.quaternion, this.scale);
  }

  /**
   * Takes it out of the batch. Idempotent. An entity's instance goes with the entity, through
   * `FPS.remove()`; removing it alone leaves the body in the world, undrawn.
   */
  remove(): void {
    this.batch.release(this);
  }
}

/**
 * Many copies of one geometry and material drawn as one `THREE.InstancedMesh`: one draw call,
 * and one more per shadow-casting light, however many instances there are. Instances are
 * render-only handles from `add()`, or `Box`, `Sphere` and other `PhysicEntity`s built with
 * `{ batch }`, which write their body's pose into their instance as an ordinary mesh would.
 *
 * Add the batch to the world like any entity and leave its `three` at the origin, unrotated:
 * instance transforms are world transforms for bodies. The batch is culled, sorted and lit as
 * one object: no per-instance frustum culling, no depth sorting among transparent instances,
 * and no per-instance material or colour.
 */
export class InstancedBatch extends GraphicEntity {
  /** The mesh every instance is drawn by. Its instance buffer is replaced when the batch grows. */
  readonly mesh: THREE.InstancedMesh;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material | THREE.Material[];
  private readonly disposeGeometry: boolean;
  // Slots [0, visibleCount) are drawn; hidden instances follow them, up to `count`.
  private slots: BatchInstance[] = [];

  constructor({ geometry, material, capacity = 16, castShadow = true, receiveShadow = true, disposeGeometry = true }: InstancedBatchOptions) {
    super();
    this.geometry = geometry;
    this.material = material;
    this.disposeGeometry = disposeGeometry;
    this.mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, capacity));
    this.mesh.count = 0;
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = receiveShadow;
    meshBatches.set(this.mesh, this);
    this.three.add(this.mesh);
  }

  /** Live instances, shown or hidden. */
  get count(): number {
    return this.slots.length;
  }

  /** Instances drawn this frame: the slots `0 … visibleCount - 1`. */
  get visibleCount(): number {
    return this.mesh.count;
  }

  /** Instances the GPU buffer holds before it grows. */
  get capacity(): number {
    return this.mesh.instanceMatrix.count;
  }

  /** Adds a render-only instance. Throws once the batch is disposed. */
  add(pose: InstancePose = {}): BatchInstance {
    return this.attach(new BatchInstance(this, pose), pose.visible !== false);
  }

  /** The instance in slot `index`, e.g. a raycast hit's `instanceId`. */
  instanceAt(index: number): BatchInstance | undefined {
    return this.slots[index];
  }

  /** @internal Used by `PhysicEntity`. */
  attach(instance: BatchInstance, visible: boolean): BatchInstance {
    if (this.disposed) throw new Error('InstancedBatch: add to a disposed batch');
    const slot = this.slots.length;
    if (slot === this.capacity) this.grow(slot * 2);
    this.slots.push(instance);
    instance.slot = slot;
    this.write(instance);
    if (visible) this.setVisible(instance, true);
    return instance;
  }

  /** @internal Writes the instance's matrix into its slot. */
  write(instance: BatchInstance): void {
    if (instance.slot < 0) return;
    instance.getMatrix(scratchMatrix).toArray(this.mesh.instanceMatrix.array, instance.slot * 16);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (instance.slot < this.mesh.count) this.invalidateBounds();
  }

  /** @internal Moves the instance across the visible/hidden boundary. */
  setVisible(instance: BatchInstance, visible: boolean): void {
    if (instance.slot < 0 || instance.visible === visible) return;
    if (visible) {
      this.swap(instance.slot, this.mesh.count);
      this.mesh.count++;
    } else {
      this.swap(instance.slot, this.mesh.count - 1);
      this.mesh.count--;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.invalidateBounds();
  }

  /** @internal */
  release(instance: BatchInstance): void {
    if (instance.slot < 0 || this.slots[instance.slot] !== instance) return;
    this.setVisible(instance, false);
    this.swap(instance.slot, this.slots.length - 1);
    this.slots.pop();
    instance.slot = -1;
  }

  /**
   * Frees the instance buffer, and the geometry unless `disposeGeometry` was false; the material
   * is left to its owner. Instances still in it are removed; their entities stay in the world,
   * undrawn, until removed themselves.
   */
  dispose(): void {
    if (this.disposed) return;
    for (const instance of this.slots) instance.slot = -1;
    this.slots = [];
    this.mesh.count = 0;
    meshBatches.delete(this.mesh);
    this.mesh.removeFromParent();
    this.mesh.dispose();
    if (this.disposeGeometry) this.geometry.dispose();
    super.dispose();
  }

  private swap(a: number, b: number): void {
    if (a === b) return;
    const array = this.mesh.instanceMatrix.array as Float32Array;
    scratchSlot.set(array.subarray(a * 16, a * 16 + 16));
    array.copyWithin(a * 16, b * 16, b * 16 + 16);
    array.set(scratchSlot, b * 16);
    const instance = this.slots[a];
    this.slots[a] = this.slots[b];
    this.slots[b] = instance;
    this.slots[a].slot = a;
    instance.slot = b;
  }

  // Three recomputes a null bounding sphere on its next cull or raycast: once a frame at most.
  private invalidateBounds(): void {
    this.mesh.boundingSphere = null;
    this.mesh.boundingBox = null;
  }

  // InstancedMesh's buffer has a fixed size. Disposing the mesh frees the old buffer on the GPU
  // (WebGLObjects) and keeps the mesh, its geometry and its material; the next frame uploads the new one.
  private grow(capacity: number): void {
    const old = this.mesh.instanceMatrix;
    const next = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
    next.setUsage(old.usage);
    (next.array as Float32Array).set(old.array as Float32Array);
    this.mesh.dispose();
    this.mesh.instanceMatrix = next;
  }
}

/** The instance a raycast hit on a batch landed on; undefined for any other hit. */
export const pickInstance = (hit: THREE.Intersection): BatchInstance | undefined => {
  if (hit.instanceId === undefined) return undefined;
  return meshBatches.get(hit.object as THREE.InstancedMesh)?.instanceAt(hit.instanceId);
};
