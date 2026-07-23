import * as THREE from 'three';
import * as bullet from 'bullet-ts';

import { PhysicEntity } from './physic';

/* Build a STATIC concave collision shape (btBvhTriangleMeshShape) from every triangle of a THREE
   object hierarchy. This is how an ARBITRARY mesh — a downloaded glTF building, a sculpted terrain,
   a whole city — becomes something the player can walk on / bump into, instead of approximating it
   with primitive boxes. Each mesh's world matrix is baked into its vertices, so the collision matches
   exactly what's rendered. The returned btTriangleMesh holds the vertex/index data the shape's BVH
   points into, so it must OUTLIVE the shape — StaticMesh keeps it and frees it in dispose().

   Scale the `root` (root.scale.setScalar(...)) BEFORE calling this if you want the collision scaled —
   it's baked from the world matrices. Concave trimesh shapes must be static (mass 0). */
function buildTriangleMeshShape(root: THREE.Object3D): {
  shape: bullet.btBvhTriangleMeshShape;
  mesh: bullet.btTriangleMesh;
  triangles: number;
} {
  root.updateWorldMatrix(true, true);
  const triMesh = new bullet.btTriangleMesh();
  // Three reused native vectors — addTriangle COPIES what it reads, so one set is safe for all tris.
  const na = new bullet.btVector3(0, 0, 0);
  const nb = new bullet.btVector3(0, 0, 0);
  const nc = new bullet.btVector3(0, 0, 0);
  const v = new THREE.Vector3();
  let triangles = 0;

  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.attributes?.position) return;
    const pos = m.geometry.attributes.position;
    const index = m.geometry.index;
    const world = m.matrixWorld;
    const put = (native: bullet.btVector3, i: number) => {
      v.fromBufferAttribute(pos, i).applyMatrix4(world);
      native.setValue(v.x, v.y, v.z);
    };
    const addTri = (i0: number, i1: number, i2: number) => {
      put(na, i0);
      put(nb, i1);
      put(nc, i2);
      triMesh.addTriangle(na, nb, nc);
      triangles++;
    };
    if (index) {
      for (let i = 0; i < index.count; i += 3) addTri(index.getX(i), index.getX(i + 1), index.getX(i + 2));
    } else {
      for (let i = 0; i < pos.count; i += 3) addTri(i, i + 1, i + 2);
    }
  });

  bullet.destroy(na);
  bullet.destroy(nb);
  bullet.destroy(nc);
  // useQuantizedAabbCompression + buildBvh: a compressed BVH is fast to raycast/query for a big static mesh.
  const shape = new bullet.btBvhTriangleMeshShape(triMesh, true, true);
  return { shape, mesh: triMesh, triangles };
}

/* A static entity whose collision IS an arbitrary mesh (via buildTriangleMeshShape). The visual is
   that same THREE object — or, when a separate `visual` is given, collision and rendering split: pass
   a simplified collision proxy as `root` (e.g. the ingest pipeline's data/3d proxy.glb) and the full
   textured model as `visual`. Both must carry the SAME transform (scale/offset) so physics stays
   aligned with what's rendered. Place with `.position`; scale the objects before constructing (the
   collision is baked). Ray-pickable like any body (so it can be made Interactable). */
export class StaticMesh extends PhysicEntity {
  readonly triangles: number;
  private triMesh: bullet.btTriangleMesh;

  constructor(root: THREE.Object3D, visual?: THREE.Object3D) {
    const { shape, mesh, triangles } = buildTriangleMeshShape(root);
    super({ mass: 0, shape }); // static; no generated geometry — we supply the mesh as our visual
    this.triMesh = mesh;
    this.triangles = triangles;
    this.three.add(visual ?? root);
  }

  dispose() {
    if (this.disposed) return;
    super.dispose();              // frees the body + the BVH shape + Three resources
    bullet.destroy(this.triMesh); // then the mesh data the shape's BVH referenced
  }
}
