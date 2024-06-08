import * as THREE from 'three';
import { ammo } from './ammo';

import { PhysicEntity } from './entity';

export type BoxOptions = {
  width?: number;
  height?: number;
  depth?: number;
  mass?: number;
  material?: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial | THREE.ShaderMaterial;
  castShadow?: boolean;
  receiveShadow?: boolean;
};

const defaultBoxOptions: BoxOptions = {
  width: 1,
  height: 1,
  depth: 1,
  mass: 1,
  material: undefined,
  castShadow: true,
  receiveShadow: true,
};

export class Box extends PhysicEntity {
  options: BoxOptions;

  constructor(options?: BoxOptions) {
    // Merging defaults with user options
    options = {...defaultBoxOptions, ...options};

    super({
      mass: options.mass!,
      shape: new ammo.btBoxShape(new ammo.btVector3(
        options.width! * 0.5,
        options.height! * 0.5,
        options.depth! * 0.5
      )),
    });

    this.options = options;
    this.options.material = options.material || createDefaultMaterial();

    // Geometry
    const geo = new THREE.BoxGeometry(options.width, options.height, options.depth);
    const mesh = new THREE.Mesh(geo, options.material);
    mesh.castShadow = options.castShadow!;
    mesh.receiveShadow = options.receiveShadow!;
    this.three.add(mesh);
  }
};

type SphereOptions = {
  radius?: number;
  mass?: number;
  material?: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial | THREE.ShaderMaterial;
  castShadow?: boolean,
  receiveShadow?: boolean,
};

const defaultSphereOptions: SphereOptions = {
  radius: 1,
  mass: 1,
  material: undefined,
  castShadow: true,
  receiveShadow: true,
};

export class Sphere extends PhysicEntity {
  options: SphereOptions;

  constructor(options?: SphereOptions) {
    // Merging defaults with user options
    options = {...defaultSphereOptions, ...options};

    super({
      mass: options.mass!,
      // material: new CANNON.Material('physics'),
      shape: new ammo.btSphereShape(options.radius!),
      // linearDamping: 0.75, // simulate friction
    });

    this.options = options;
    this.options.material = options.material || createDefaultMaterial();

    // Geometry
    const geo = new THREE.SphereGeometry(options.radius!);
    const mesh = new THREE.Mesh(geo, this.options.material);
    mesh.castShadow = options.castShadow!;
    mesh.receiveShadow = options.receiveShadow!;
    this.three.add(mesh);
  }
};

const createDefaultMaterial = () => {
  return new THREE.MeshBasicMaterial({
    color: Math.random() * 0xffffff,
    wireframe: true,
  });
};
