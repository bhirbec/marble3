import * as THREE from 'three';
import * as CANNON from 'cannon-es';

import { ITerrain } from './index';


export class Grid implements ITerrain {
  width: number = 30;
  three: THREE.Object3D;
  body: CANNON.Body;
  created: boolean = false;

  constructor(width: number = 50) {
    this.width = width;

    // Geometry and material
    this.three = new THREE.Group();
    
    // Grid helper
    const gridHelper = new THREE.GridHelper(this.width, this.width); // Size and divisions
    this.three.add(gridHelper); // Add the grid helper to the mesh

    // Physics
    this.body = new CANNON.Body({
      mass: 0,
      material: new CANNON.Material('physics'),
    });
    this.body.addShape(new CANNON.Plane());

    // Rotate the plane to be horizontal
    this.body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  }

  generate() {
    // No meshes to generate (already generated)
  }

  update(world: CANNON.World, entityId: string, x: number, z: number) {
    if (!this.created) { 
      world.addBody(this.body);
      this.created = true;  
    }    
  }
};
