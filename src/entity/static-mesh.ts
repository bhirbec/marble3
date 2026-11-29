import * as THREE from 'three';
import * as bullet from '../bullet';

import { PhysicEntity } from './physic';
import { EdgeSmoother, smoothEdges, stopSmoothing } from './smooth-edges';

export interface StaticMeshOptions {
  /* Corrects contacts on the edges and vertices where faces meet within this many degrees (true: 45),
     so a ball crosses them as it would a smooth surface; see smooth-edges.ts. Off by default. */
  smoothEdges?: boolean | number;
}

/* A static entity whose collision IS an arbitrary mesh. The visual is that same THREE
   object — or, when a separate `visual` is given, collision and rendering split: pass a
   simplified collision proxy as `root` (e.g. a decimated proxy.glb) and
   the full textured model as `visual`. Both must carry the SAME transform (scale/offset)
   so physics stays aligned with what's rendered. Place with `.position`; scale the
   objects before constructing (the collision is baked). Ray-pickable like any body (so
   it can be made Interactable).

   Instanced geometry is SHARED, not duplicated: a glTF that places one pillar mesh
   4× stores its triangles + BVH once, referenced by 4 btCompoundShape children with rigid
   per-child transforms. `triangles` counts what the world collides with (per instance);
   `storedTriangles` counts what Bullet actually holds in memory. */
export class StaticMesh extends PhysicEntity {
  readonly triangles: number;
  readonly storedTriangles: number;
  private owned: { shapes: bullet.btCollisionShape[]; meshes: bullet.btTriangleMesh[] };
  private smoother?: EdgeSmoother;

  constructor(root: THREE.Object3D, visual?: THREE.Object3D, { smoothEdges: smooth = false }: StaticMeshOptions = {}) {
    const built = buildCompoundMeshShape(root);
    super({ mass: 0, shape: built.shape }); // static; no generated geometry — we supply the mesh as our visual
    this.owned = built.owned;
    this.triangles = built.triangles;
    this.storedTriangles = built.storedTriangles;
    if (smooth !== false) this.smoother = new EdgeSmoother(worldTriangles(root), smooth === true ? 45 : smooth);
    this.three.add(visual ?? root);
  }

  registerPhysics(world: bullet.btDiscreteDynamicsWorld) {
    super.registerPhysics(world);
    if (this.smoother) smoothEdges(world, this.body, this.smoother);
  }

  unregisterPhysics(world: bullet.btDiscreteDynamicsWorld) {
    if (this.smoother) stopSmoothing(this.body);
    super.unregisterPhysics(world);
  }

  dispose() {
    if (this.disposed) return;
    super.dispose();                                       // frees the body + the compound + Three resources
    for (const s of this.owned.shapes) bullet.destroy(s);  // then the child shapes the compound referenced
    for (const m of this.owned.meshes) bullet.destroy(m);  // then the mesh data their BVHs pointed into
  }
}

/* Build a STATIC concave collision shape from every triangle of a THREE object hierarchy:
   a btCompoundShape whose children are btBvhTriangleMeshShapes. This is how an ARBITRARY
   mesh — a downloaded glTF building, a whole city — becomes something the player can walk
   on / bump into, instead of approximating it with primitive boxes.

   Sharing: nodes that reference the same BufferGeometry at the same scale share ONE baked
   triangle mesh + BVH (the expensive parts); each placement is a compound child carrying
   only a rigid transform. Scale can't ride on the child transform (Bullet child transforms
   are rotation+translation only, and this Ammo build has no btScaledBvhTriangleMeshShape),
   so it's baked into the shared vertices and made part of the sharing key — instances
   differing only in position/rotation still collapse to one bake.

   Fallback: a node whose world matrix doesn't decompose cleanly into T·R·S (shear from
   rotated non-uniform-scale chains) is baked the old way — world-space triangles into a
   dedicated identity-transform child — correct, just unshared.

   The returned btTriangleMeshes hold the vertex/index data the BVHs point into, so they
   must OUTLIVE the shapes — StaticMesh keeps them and frees them in dispose(). Concave
   trimesh shapes must be static (mass 0). */
function buildCompoundMeshShape(root: THREE.Object3D): {
  shape: bullet.btCompoundShape;
  owned: { shapes: bullet.btCollisionShape[]; meshes: bullet.btTriangleMesh[] };
  triangles: number;
  storedTriangles: number;
} {
  root.updateWorldMatrix(true, true);
  const compound = new bullet.btCompoundShape();
  const owned = { shapes: [] as bullet.btCollisionShape[], meshes: [] as bullet.btTriangleMesh[] };
  // (geometry, scale) → the shared bake
  const shared = new Map<string, { shape: bullet.btBvhTriangleMeshShape; triangles: number }>();
  let irregular: bullet.btTriangleMesh | null = null;

  // Three reused native vectors — addTriangle COPIES what it reads, so one set is safe for all tris.
  const na = new bullet.btVector3(0, 0, 0);
  const nb = new bullet.btVector3(0, 0, 0);
  const nc = new bullet.btVector3(0, 0, 0);
  const v = new THREE.Vector3();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const recomposed = new THREE.Matrix4();
  let triangles = 0;
  let storedTriangles = 0;

  // Bake one geometry's triangles into `triMesh`, mapping each vertex through `mapVertex`.
  const bake = (geometry: THREE.BufferGeometry, triMesh: bullet.btTriangleMesh, mapVertex: (vec: THREE.Vector3) => void): number => {
    const pos = geometry.attributes.position;
    const index = geometry.index;
    let count = 0;
    const put = (native: bullet.btVector3, i: number) => {
      v.fromBufferAttribute(pos, i);
      mapVertex(v);
      native.setValue(v.x, v.y, v.z);
    };
    const addTri = (i0: number, i1: number, i2: number) => {
      put(na, i0);
      put(nb, i1);
      put(nc, i2);
      triMesh.addTriangle(na, nb, nc);
      count++;
    };
    if (index) {
      for (let i = 0; i < index.count; i += 3) addTri(index.getX(i), index.getX(i + 1), index.getX(i + 2));
    } else {
      for (let i = 0; i < pos.count; i += 3) addTri(i, i + 1, i + 2);
    }
    return count;
  };

  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.attributes?.position) return;

    m.matrixWorld.decompose(p, q, s);
    recomposed.compose(p, q, s);
    if (!matricesClose(recomposed, m.matrixWorld)) {
      // Sheared transform — bake world-space into the shared irregular child (unshared but correct).
      if (!irregular) irregular = new bullet.btTriangleMesh();
      const world = m.matrixWorld;
      const n = bake(m.geometry, irregular, (vec) => vec.applyMatrix4(world));
      triangles += n;
      storedTriangles += n;
      return;
    }

    const key = `${m.geometry.uuid}|${s.x.toFixed(6)},${s.y.toFixed(6)},${s.z.toFixed(6)}`;
    let entry = shared.get(key);
    if (!entry) {
      const triMesh = new bullet.btTriangleMesh();
      const scale = s.clone();
      const n = bake(m.geometry, triMesh, (vec) => vec.multiply(scale));
      // useQuantizedAabbCompression + buildBvh: a compressed BVH is fast to raycast/query for a big static mesh.
      const shape = new bullet.btBvhTriangleMeshShape(triMesh, true, true);
      owned.meshes.push(triMesh);
      owned.shapes.push(shape);
      storedTriangles += n;
      entry = { shape, triangles: n };
      shared.set(key, entry);
    }

    // Rigid per-instance placement; Bullet copies the transform, so free the natives after.
    const origin = new bullet.btVector3(p.x, p.y, p.z);
    const rotation = new bullet.btQuaternion(q.x, q.y, q.z, q.w);
    const transform = new bullet.btTransform(rotation, origin);
    compound.addChildShape(transform, entry.shape);
    bullet.destroy(transform);
    bullet.destroy(rotation);
    bullet.destroy(origin);
    triangles += entry.triangles;
  });

  if (irregular) {
    const shape = new bullet.btBvhTriangleMeshShape(irregular, true, true);
    owned.meshes.push(irregular);
    owned.shapes.push(shape);
    const identity = new bullet.btTransform();
    identity.setIdentity();
    compound.addChildShape(identity, shape);
    bullet.destroy(identity);
  }

  bullet.destroy(na);
  bullet.destroy(nb);
  bullet.destroy(nc);
  return { shape: compound, owned, triangles, storedTriangles };
}

/* Every triangle of the hierarchy as the collision bakes it, in world space: the body's own frame
   at construction, which is identity. */
function worldTriangles(root: THREE.Object3D): number[] {
  const out: number[] = [];
  const v = new THREE.Vector3();
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.attributes?.position) return;
    const pos = m.geometry.attributes.position;
    const index = m.geometry.index;
    const count = index ? index.count : pos.count;
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(m.matrixWorld);
      out.push(v.x, v.y, v.z);
    }
  });
  return out;
}

// TRS-decomposition fidelity check: tolerant enough for float noise, strict enough to
// catch real shear.
function matricesClose(a: THREE.Matrix4, b: THREE.Matrix4): boolean {
  let maxAbs = 0;
  for (let i = 0; i < 16; i++) maxAbs = Math.max(maxAbs, Math.abs(b.elements[i]));
  const tolerance = 1e-4 * (1 + maxAbs);
  for (let i = 0; i < 16; i++) {
    if (Math.abs(a.elements[i] - b.elements[i]) > tolerance) return false;
  }
  return true;
}
