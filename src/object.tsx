import * as THREE from 'three';
import { ammo } from './ammo';

import { Entity } from './entity';

export class Box extends Entity {
  width: number = 2;
  height: number = 2;
  depth: number = 2;

  constructor(
    width: number = 2,
    height: number = 2,
    depth: number = 2,
    mass: number = 1,
    material?: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial | THREE.ShaderMaterial,
  ) {
    super({
      mass: mass,
      // material: new CANNON.Material('physics'),
      shape: new ammo.btBoxShape(new ammo.btVector3(
        width * 0.5,
        height * 0.5,
        depth * 0.5
      )),
    });

    this.width = width;
    this.height = height;
    this.depth = depth;

    // Geometry
    const geo = new THREE.BoxGeometry(width, height, depth);
    const mesh = new THREE.Mesh(geo, material || createDefaultMaterial());
    this.three.add(mesh);
  }
};

export class Sphere extends Entity {
  size: number;

  constructor(size: number = 1) {
    super({
      mass: 1,
      // material: new CANNON.Material('physics'),
      shape: new ammo.btSphereShape(size),
      // linearDamping: 0.75, // simulate friction
    });

    this.size = size;

    // Geometry
    const geo = new THREE.SphereGeometry(size);
    const material = createDefaultMaterial();
    const mesh = new THREE.Mesh(geo, material);
    this.three.add(mesh);
  }
};

const createDefaultMaterial = () => {
  return new THREE.MeshBasicMaterial({
    color: Math.random() * 0xffffff,
    wireframe: true,
  });
};
