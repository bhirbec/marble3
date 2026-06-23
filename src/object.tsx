import * as THREE from 'three';
import { ammo } from './ammo';

import { PhysicEntity } from './entity';

export interface BoxOptions {
  width?: number;
  height?: number;
  depth?: number;
  mass?: number;
  material?: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial | THREE.ShaderMaterial;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export class Box extends PhysicEntity {
  constructor({
    width = 1,
    height = 1,
    depth = 1,
    mass = 1,
    material,
    castShadow = true,
    receiveShadow = true,
  }: BoxOptions = {}) {
    super({
      mass,
      shape: new ammo.btBoxShape(new ammo.btVector3(width * 0.5, height * 0.5, depth * 0.5)),
      geometry: new THREE.BoxGeometry(width, height, depth),
      material,
      castShadow,
      receiveShadow,
    });
  }
};

export interface SphereOptions {
  radius?: number;
  mass?: number;
  material?: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial | THREE.ShaderMaterial;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export class Sphere extends PhysicEntity {
  constructor({
    radius = 1,
    mass = 1,
    material,
    castShadow = true,
    receiveShadow = true,
  }: SphereOptions = {}) {
    super({
      mass,
      shape: new ammo.btSphereShape(radius),
      geometry: new THREE.SphereGeometry(radius),
      material,
      castShadow,
      receiveShadow,
    });
  }
};
