import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import * as bullet from '../../src/bullet';
import { InstancedBatch, PhysicEntity, pickInstance, type BatchInstance } from '../../src/entity';
import { Box, Sphere } from '../../src/object';
import { createWorld, type World } from './world';

let w: World;
beforeEach(() => { w = createWorld(); });
afterEach(() => w.dispose());

const material = new THREE.MeshStandardMaterial();
const unitBox = () => new InstancedBatch({ geometry: new THREE.BoxGeometry(1, 1, 1), material });
const at = (x: number, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// The matrix the GPU will draw slot `i` with.
const slotMatrix = (batch: InstancedBatch, i: number) => {
  const m = new THREE.Matrix4();
  batch.mesh.getMatrixAt(i, m);
  return m;
};
const expectMatrix = (actual: THREE.Matrix4, expected: THREE.Matrix4) =>
  actual.elements.forEach((v, i) => expect(v).toBeCloseTo(expected.elements[i], 5));
// Every live instance is drawn from the slot its handle names, with its own matrix.
const expectConsistent = (batch: InstancedBatch, instances: BatchInstance[]) => {
  for (const inst of instances) {
    expect(batch.instanceAt(inst.index)).toBe(inst);
    expectMatrix(slotMatrix(batch, inst.index), inst.getMatrix(new THREE.Matrix4()));
  }
  expect(batch.mesh.count).toBe(instances.filter((i) => i.visible).length);
};

describe('InstancedBatch', () => {
  it('draws each instance from the slot its handle names, through removals and visibility changes', () => {
    const batch = w.add(unitBox());
    const instances = Array.from({ length: 10 }, (_, i) => batch.add({ position: at(i), scale: at(1, i + 1, 1) }));
    expectConsistent(batch, instances);

    instances[3].remove();
    instances[0].visible = false;
    instances[7].visible = false;
    instances[9].remove();
    instances[7].remove();
    const live = instances.filter((i) => !i.removed);
    expect(live.length).toBe(7);
    expect(batch.count).toBe(7);
    expectConsistent(batch, live);
    expect(instances[0].visible).toBe(false);
    expect(instances[0].index).toBeGreaterThanOrEqual(batch.visibleCount); // hidden slots follow the drawn ones

    instances[0].visible = true;
    const extra = batch.add({ position: at(50), visible: false });
    expectConsistent(batch, [...live, extra]);
    expect([instances[3].index, instances[9].index]).toEqual([-1, -1]);
    instances[3].remove(); // idempotent
    expect(batch.count).toBe(8);
  });

  it('grows its buffer past the capacity and keeps every matrix', () => {
    const batch = w.add(new InstancedBatch({ geometry: new THREE.BoxGeometry(), material, capacity: 2 }));
    const mesh = batch.mesh;
    const instances = Array.from({ length: 37 }, (_, i) => batch.add({ position: at(i, i, -i) }));
    expect(batch.capacity).toBeGreaterThanOrEqual(37);
    expect(batch.mesh).toBe(mesh);
    expectConsistent(batch, instances);
  });

  it('keeps bounds in step with the instances, for culling and raycasts', () => {
    const batch = w.add(unitBox());
    const a = batch.add({ position: at(0) });
    batch.add({ position: at(10) });
    batch.mesh.computeBoundingSphere();
    const before = batch.mesh.boundingSphere!.radius;
    a.setPose(at(-30), new THREE.Quaternion());
    expect(batch.mesh.boundingSphere).toBeNull(); // the renderer recomputes it on its next cull
    batch.mesh.computeBoundingSphere();
    expect(batch.mesh.boundingSphere!.radius).toBeGreaterThan(before);
  });

  it('resolves a raycast hit to the instance, after another one moved into its old slot', () => {
    const batch = w.add(unitBox());
    const doomed = batch.add({ position: at(0) });
    const target = batch.add({ position: at(5) });
    doomed.remove(); // `target` now draws from slot 0
    batch.three.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(at(5, 10, 0), at(0, -1, 0));
    const hits = ray.intersectObject(batch.three, true);
    expect(hits.length).toBeGreaterThan(0);
    expect(pickInstance(hits[0])).toBe(target);
    expect(pickInstance({ ...hits[0], instanceId: undefined })).toBeUndefined();
  });

  it('frees its instance buffer and geometry, never the material or a geometry it was told to keep', () => {
    const disposed: string[] = [];
    const geometry = new THREE.BoxGeometry();
    const shared = new THREE.BoxGeometry();
    const mat = new THREE.MeshStandardMaterial();
    geometry.addEventListener('dispose', () => disposed.push('geometry'));
    shared.addEventListener('dispose', () => disposed.push('shared'));
    mat.addEventListener('dispose', () => disposed.push('material'));

    const owner = w.add(new InstancedBatch({ geometry, material: mat }));
    const keeper = w.add(new InstancedBatch({ geometry: shared, material: mat, disposeGeometry: false }));
    owner.mesh.addEventListener('dispose', () => disposed.push('owner buffer'));
    const inst = owner.add();
    const crate = w.add(new Box({ batch: owner, mass: 0 }));
    keeper.add();

    w.remove(crate);
    inst.remove();
    expect(disposed).toEqual([]); // removing instances frees nothing shared
    w.remove(owner);
    w.remove(keeper);
    expect(disposed).toEqual(['owner buffer', 'geometry']);
    expect(owner.three.parent).toBeNull();
    expect(() => owner.add()).toThrow(/disposed/);
  });
});

describe('batched PhysicEntity', () => {
  it('draws a Box or Sphere at its body pose and size, tumbling with it', () => {
    const boxes = w.add(new InstancedBatch({ geometry: new THREE.BoxGeometry(2, 2, 2), material }));
    const balls = w.add(new InstancedBatch({ geometry: new THREE.SphereGeometry(0.5), material }));
    const q = new THREE.Quaternion().setFromAxisAngle(at(1, 1, 0).normalize(), 0.7);
    // [entity, its size over the batch geometry's]
    const cases: Array<[PhysicEntity, THREE.Vector3]> = [
      [w.add(new Box({ width: 1, height: 3, depth: 2, position: at(0, 5), quaternion: q, batch: boxes })), at(0.5, 1.5, 1)],
      [w.add(new Sphere({ radius: 0.8, position: at(4, 6), batch: balls })), at(1.6, 1.6, 1.6)],
    ];
    w.add(new Box({ width: 40, height: 1, depth: 40, mass: 0, position: at(0, -0.5), material }));
    for (const [e] of cases) e.body.setActivationState(bullet.DISABLE_DEACTIVATION);
    // What an ordinary mesh of the entity's own size would be drawn with.
    const check = () => {
      for (const [e, scale] of cases) {
        const t = e.body.getWorldTransform();
        const o = t.getOrigin();
        const r = t.getRotation();
        const expected = new THREE.Matrix4().compose(at(o.x(), o.y(), o.z()), new THREE.Quaternion(r.x(), r.y(), r.z(), r.w()), scale);
        expectMatrix(slotMatrix(e.instance!.batch, e.instance!.index), expected);
      }
    };
    check();
    w.step(90);
    expect(cases[0][0].position.y).toBeLessThan(4);
    check();
  });

  it('keeps its instance when other entities leave the batch, and leaves with its entity', () => {
    const batch = w.add(unitBox());
    const crates = Array.from({ length: 6 }, (_, i) => w.add(new Box({ batch, position: at(i * 3, 2) })));
    w.remove(crates[0]);
    w.remove(crates[4]);
    w.step(30);
    for (const crate of [crates[1], crates[2], crates[3], crates[5]]) {
      expect(crate.instance!.batch.instanceAt(crate.instance!.index)).toBe(crate.instance);
      const p = crate.instance!.getMatrix(new THREE.Matrix4());
      expectMatrix(slotMatrix(batch, crate.instance!.index), p);
      expect(new THREE.Vector3().setFromMatrixPosition(p).distanceTo(crate.position)).toBeLessThan(1e-5);
    }
    expect(crates[0].instance!.removed).toBe(true);
    expect(batch.count).toBe(4);
  });

  it('hides its instance with three.visible, and follows a teleport', () => {
    const batch = w.add(unitBox());
    const crate = w.add(new Box({ batch, mass: 0, position: at(1, 1, 1) }));
    crate.three.visible = false;
    expect(crate.instance!.visible).toBe(false);
    expect(batch.visibleCount).toBe(0);
    crate.instance!.visible = true;
    expect(crate.three.visible).toBe(true);
    crate.position = at(7, 1, 1);
    expect(new THREE.Vector3().setFromMatrixPosition(slotMatrix(batch, crate.instance!.index)).x).toBeCloseTo(7, 6);
  });

  it('refuses what its batch decides, and a batch of the wrong shape', () => {
    const batch = w.add(unitBox());
    expect(() => new Box({ batch, material })).toThrow(/from its batch/);
    expect(() => new Box({ batch, castShadow: false })).toThrow(/from its batch/);
    const balls = w.add(new InstancedBatch({ geometry: new THREE.SphereGeometry(), material }));
    expect(() => new Box({ batch: balls })).toThrow(/BoxGeometry/);
    expect(() => new Sphere({ batch })).toThrow(/SphereGeometry/);
    expect(batch.count).toBe(0);
  });

  it('outlives its batch: the body stays, undrawn', () => {
    const batch = w.add(unitBox());
    const crate = w.add(new Box({ batch, position: at(0, 3) }));
    w.remove(batch);
    expect(crate.instance!.removed).toBe(true);
    w.step(10); // a sync into a removed instance is a no-op
    expect(crate.position.y).toBeLessThan(3);
  });
});
