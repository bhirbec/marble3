import * as THREE from 'three';
import Ammo from 'ammo';
import { ammo } from '../ammo';

import { ITerrain } from './index';

export class Grid implements ITerrain {
  width: number = 30;
  three: THREE.Object3D;
  body: Ammo.btRigidBody;
  created: boolean = false;

  constructor(width: number = 50) {
    this.width = width;

    // Geometry
    this.three = new THREE.Group();
    
    // Create a GridHelper with color parameters
    const colorCenterLine = 0xff0000; // Red for the center line
    const colorGrid = 0x00ff66; // Green for the grid lines
    const gridHelper = new THREE.GridHelper(this.width, this.width, colorCenterLine, colorGrid);
    this.three.add(gridHelper);

    // Create the collision shape for the plane
    const normal = new ammo.btVector3(0, 1, 0); // Plane normal pointing up
    const shape = new ammo.btStaticPlaneShape(normal, 0);

    // Create the rigid body's transform (position and orientation)
    const transform = new ammo.btTransform();
    transform.setIdentity();
    transform.setOrigin(new ammo.btVector3(0, 0, 0));

    const mass = 0; // Static bodies have zero mass
    const localInertia = new ammo.btVector3(0, 0, 0); // Inertia is zero for static bodies

    const motionState = new ammo.btDefaultMotionState(transform);
    const rbInfo = new ammo.btRigidBodyConstructionInfo(mass, motionState, shape, localInertia);
    this.body = new ammo.btRigidBody(rbInfo);    
  }

  generate() {
    // No meshes to generate (already generated)
  }

  update(world: Ammo.btDiscreteDynamicsWorld, entityId: string, x: number, z: number) {
    if (!this.created) { 
      world.addRigidBody(this.body);
      this.created = true;  
    }    
  }
};
