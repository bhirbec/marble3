import * as THREE from 'three';
import * as bullet from './bullet';

import { PhysicEntity, PhysicEntityOptions } from './entity';
import { forgetSphere, rememberSphere } from './entity/smooth-edges';

/**
 * Dimensions default to 1. `mass`, `material`, shadows and `batch` are those of
 * `PhysicEntityOptions`; a batch must draw a `THREE.BoxGeometry`, scaled to each box's size.
 */
export interface BoxOptions extends Omit<PhysicEntityOptions, 'shape' | 'geometry' | 'instanceScale'> {
  width?: number;
  height?: number;
  depth?: number;
}

/** A box-shaped rigid body with a matching mesh, centred on its position. */
export class Box extends PhysicEntity {
  constructor({ width = 1, height = 1, depth = 1, ...rest }: BoxOptions = {}) {
    const batched = rest.batch && batchGeometry(rest.batch.geometry, THREE.BoxGeometry, 'Box');
    super({
      ...rest,
      instanceScale: batched && { x: width / batched.parameters.width, y: height / batched.parameters.height, z: depth / batched.parameters.depth },
      shape: new bullet.btBoxShape(new bullet.btVector3(width * 0.5, height * 0.5, depth * 0.5)),
      geometry: batched ? undefined : new THREE.BoxGeometry(width, height, depth),
    });
  }
}

// The kind's name is passed in: a consumer's minifier may rename the class.
const batchGeometry = <G extends THREE.BufferGeometry>(geometry: THREE.BufferGeometry, kind: new (...args: never[]) => G, name: string): G => {
  if (!(geometry instanceof kind)) throw new Error(`${name}: its batch must draw a THREE.${name}Geometry`);
  return geometry;
};

/** A batch must draw a `THREE.SphereGeometry`, scaled to each sphere's radius. */
export interface SphereOptions extends Omit<PhysicEntityOptions, 'shape' | 'geometry' | 'instanceScale'> {
  /** Default 1. */
  radius?: number;
}

/** A spherical rigid body with a matching mesh. */
export class Sphere extends PhysicEntity {
  constructor({ radius = 1, ...rest }: SphereOptions = {}) {
    const batched = rest.batch && batchGeometry(rest.batch.geometry, THREE.SphereGeometry, 'Sphere');
    const r = batched ? radius / batched.parameters.radius : 1;
    super({
      ...rest,
      instanceScale: batched && { x: r, y: r, z: r },
      shape: new bullet.btSphereShape(radius),
      geometry: batched ? undefined : new THREE.SphereGeometry(radius),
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
 * Builds a collision shape from a geometry's vertices, or from points as flat x, y, z: their
 * convex hull, so holes and dents are filled in. A geometry must be centred on the origin. Unlike a
 * bounding sphere, a faceted shape built this way rests on its faces instead of floating above the
 * floor. `optimize` keeps only the hull's corners, which every contact test then skips the rest of.
 */
export const convexHullShape = (source: THREE.BufferGeometry | ArrayLike<number>, { optimize = false } = {}): bullet.btConvexHullShape => {
  const shape = new bullet.btConvexHullShape();
  const v = new bullet.btVector3(0, 0, 0);
  if (source instanceof THREE.BufferGeometry) {
    const pos = source.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.setValue(pos.getX(i), pos.getY(i), pos.getZ(i));
      shape.addPoint(v, false); // btConvexHullShape copies the point; recalc once below
    }
  } else {
    for (let i = 0; i + 2 < source.length; i += 3) {
      v.setValue(source[i], source[i + 1], source[i + 2]);
      shape.addPoint(v, false);
    }
  }
  if (optimize) shape.optimizeConvexHull();
  shape.recalcLocalAabb();
  bullet.destroy(v);
  return shape;
};

/** An infinite plane facing `normal`, `offset` along it from the origin: static ground. */
export const planeShape = (normal: THREE.Vector3Like = { x: 0, y: 1, z: 0 }, offset = 0): bullet.btStaticPlaneShape => {
  const n = new bullet.btVector3(normal.x, normal.y, normal.z);
  const shape = new bullet.btStaticPlaneShape(n, offset);
  bullet.destroy(n);
  return shape;
};
