import * as THREE from 'three';
import * as CANNON from 'cannon-es';

import { Entity } from './entity';

export class Box extends Entity {
  width: number = 2;
  height: number = 2;
  depth: number = 2;

  constructor(width: number = 2, height: number = 2, depth: number = 2) {
    super({
      mass: 0,
      material: new CANNON.Material('physics'),
      shape: new CANNON.Box(new CANNON.Vec3(width * 0.5, height * 0.5, depth * 0.5)),
    });

    this.width = width;
    this.height = height;
    this.depth = depth;

    // Geometry
    const geo = new THREE.BoxGeometry(width, height, depth);
    const material = new THREE.MeshBasicMaterial({ 
      color: 0x00ffd0,
      // wireframe: true, 
    });
    const mesh = new THREE.Mesh(geo, material);
    this.three.add(mesh);    
  }
};

export class Sphere extends Entity {
  size: number;

  constructor(size: number = 1) {
    super({
      mass: 1,
      material: new CANNON.Material('physics'),
      shape: new CANNON.Sphere(size),
      linearDamping: 0.75, // simulate friction
    });
    
    this.size = size;

    // Geometry
    const geo = new THREE.SphereGeometry(size);
    const material = new THREE.MeshBasicMaterial({ 
      color: 0xff0000,
      wireframe: true, 
    });
    const mesh = new THREE.Mesh(geo, material);
    this.three.add(mesh);
  }
};
