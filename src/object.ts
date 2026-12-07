import * as THREE from 'three';
import * as bullet from './bullet';

import { PhysicEntity, PhysicEntityOptions } from './entity';
import { forgetSphere, rememberSphere } from './entity/smooth-edges';

/** Dimensions default to 1. `mass`, `material` and shadows are those of `PhysicEntityOptions`. */
export interface BoxOptions extends Omit<PhysicEntityOptions, 'shape' | 'geometry'> {
  width?: number;
  height?: number;
  depth?: number;
}

/** A box-shaped rigid body with a matching mesh, centred on its position. */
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
  /** Default 1. */
  radius?: number;
}

/** A spherical rigid body with a matching mesh. */
export class Sphere extends PhysicEntity {
  constructor({ radius = 1, ...rest }: SphereOptions = {}) {
    super({
      ...rest,
      shape: new bullet.btSphereShape(radius),
      geometry: new THREE.SphereGeometry(radius),
    });
    rememberSphere(this.body, radius); // a smoothed mesh puts its contact point under the centre
    // A sphere has no gyroscopic torque; Bullet 3's default implicit step only adds rounding noise
    // to its spin, which moved a spinning golf ball's landing 0.45 m against Bullet 2.82 (ticket #1352).
    this.body.setFlags(this.body.getFlags() & ~bullet.BT_ENABLE_GYROSCOPIC_FORCE_IMPLICIT_BODY);
  }

  dispose() {
    if (!this.disposed) forgetSphere(this.body);
    super.dispose();
  }
}

export interface IcosahedronOptions extends Omit<PhysicEntityOptions, 'shape' | 'geometry'> {
  /** Default 1. */
  radius?: number;
  /** Subdivision level. Default 0, the 12-vertex icosahedron. */
  detail?: number;
}

/** An icosahedron that collides as its own convex hull, so it comes to rest on a face. */
export class Icosahedron extends PhysicEntity {
  constructor({ radius = 1, detail = 0, ...rest }: IcosahedronOptions = {}) {
    const geometry = new THREE.IcosahedronGeometry(radius, detail);
    super({ ...rest, shape: convexHullShape(geometry), geometry });
  }
}

export interface TorusOptions extends Omit<PhysicEntityOptions, 'shape' | 'geometry'> {
  /** Radius of the ring. Default 1. */
  radius?: number;
  /** Radius of the tube. Default 0.4. */
  tube?: number;
  /** Default 12. */
  radialSegments?: number;
  /** Default 24. */
  tubularSegments?: number;
}

/**
 * A torus that collides as its convex hull, a solid lens: nothing passes through the hole. A
 * ring to thread needs a `StaticMesh` or a compound shape.
 */
export class Torus extends PhysicEntity {
  constructor({ radius = 1, tube = 0.4, radialSegments = 12, tubularSegments = 24, ...rest }: TorusOptions = {}) {
    const geometry = new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments);
    super({ ...rest, shape: convexHullShape(geometry), geometry });
  }
}

/**
 * Builds a collision shape from a geometry's vertices: its convex hull, so holes and dents are
 * filled in. The geometry must be centred on the origin. Unlike a bounding sphere, a faceted
 * shape built this way rests on its faces instead of floating above the floor.
 */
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
