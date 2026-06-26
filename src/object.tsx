import * as THREE from 'three';
import * as bullet from 'bullet-ts';

import { PhysicEntity, PhysicEntityOptions } from './entity';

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
};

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
  }
};
