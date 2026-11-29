import * as THREE from 'three';
import * as bullet from './bullet';

import { PhysicEntity, PhysicEntityOptions } from './entity';
import { forgetSphere, rememberSphere } from './entity/smooth-edges';

// Box/Sphere just turn friendly dimensions into a shape + geometry; everything else
// (mass, material, shadows — see PhysicEntityOptions) is inherited and forwarded to
// PhysicEntity unchanged.
export interface BoxOptions extends Omit<PhysicEntityOptions, 'shape' | 'geometry'> {
  width?: number;  // default 1
  height?: number; // default 1
  depth?: number;  // default 1
}

export class Box extends PhysicEntity {
  constructor({ width = 1, height = 1, depth = 1, ...rest }: BoxOptions = {}) {
    super({
      ...rest,
      shape: new bullet.btBoxShape(new bullet.btVector3(width * 0.5, height * 0.5, depth * 0.5)),
      geometry: new THREE.BoxGeometry(width, height, depth),
    });
  }
}

export interface SphereOptions extends Omit<PhysicEntityOptions, 'shape' | 'geometry'> {
  radius?: number; // default 1
}

export class Sphere extends PhysicEntity {
  constructor({ radius = 1, ...rest }: SphereOptions = {}) {
    super({
      ...rest,
      shape: new bullet.btSphereShape(radius),
      geometry: new THREE.SphereGeometry(radius),
    });
    rememberSphere(this.body, radius); // a smoothed mesh puts its contact point under the centre
  }

  dispose() {
    if (!this.disposed) forgetSphere(this.body);
    super.dispose();
  }
}

export interface IcosahedronOptions extends Omit<PhysicEntityOptions, 'shape' | 'geometry'> {
  radius?: number; // default 1
  detail?: number; // subdivision level (default 0 = 12-vertex icosahedron)
}

export class Icosahedron extends PhysicEntity {
  constructor({ radius = 1, detail = 0, ...rest }: IcosahedronOptions = {}) {
    const geometry = new THREE.IcosahedronGeometry(radius, detail);
    super({ ...rest, shape: convexHullShape(geometry), geometry });
  }
}

export interface TorusOptions extends Omit<PhysicEntityOptions, 'shape' | 'geometry'> {
  radius?: number;          // ring radius (default 1)
  tube?: number;            // tube radius (default 0.4)
  radialSegments?: number;  // default 12
  tubularSegments?: number; // default 24
}

// NOTE: the collision shape is the convex hull of the torus (a solid lens) — the hole is
// not collidable. A true ring would need a compound shape or a (static) triangle mesh.
export class Torus extends PhysicEntity {
  constructor({ radius = 1, tube = 0.4, radialSegments = 12, tubularSegments = 24, ...rest }: TorusOptions = {}) {
    const geometry = new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments);
    super({ ...rest, shape: convexHullShape(geometry), geometry });
  }
}

// Build a convex hull collision shape from a geometry's vertices. Exact for convex
// geometries (e.g. an icosahedron); for a concave one (e.g. a torus) it's the solid
// convex hull — the hole/dents are filled. Geometry must be origin-centered. Use this
// (instead of a circumscribing sphere) when the visual's resting contact must match the
// collision — a sphere whose radius is the vertex distance leaves the faceted visual
// floating above the floor.
export const convexHullShape = (geometry: THREE.BufferGeometry): bullet.btConvexHullShape => {
  const shape = new bullet.btConvexHullShape();
  const pos = geometry.attributes.position;
  const v = new bullet.btVector3(0, 0, 0);
  for (let i = 0; i < pos.count; i++) {
    v.setValue(pos.getX(i), pos.getY(i), pos.getZ(i));
    shape.addPoint(v, false); // btConvexHullShape copies the point; recalc once below
  }
  shape.recalcLocalAabb();
  bullet.destroy(v);
  return shape;
};
