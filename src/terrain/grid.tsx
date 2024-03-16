import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { ammo } from '../ammo';
import Ammo from 'ammo'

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
    // Define the colors for the center line and the grid lines
    const colorCenterLine = 0x00ff00; // Red for the center line
    const colorGrid = 0x00ff66; // Green for the grid lines

    // Create a GridHelper with color parameters
    const gridHelper = new THREE.GridHelper(this.width, this.width, colorCenterLine, colorGrid);

    // Add the grid helper to the mesh
    this.three.add(gridHelper);

    // CANNON Physics
    this.body = this.cannonBody()
  }

  cannonBody() {
    const body = new CANNON.Body({
      mass: 0,
      material: new CANNON.Material('physics'),
    });
    body.addShape(new CANNON.Plane());

    // Rotate the plane to be horizontal
    body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);

    return body;
  }

  ammoBody(): Ammo.btRigidBody {
    let pos = {x: 0, y: 0, z: 0};
    let scale = {x: 50, y: 2, z: 50};
    let quat = {x: 0, y: 0, z: 0, w: 1};
    let mass = 0;

    let transform = new ammo.btTransform();
    transform.setIdentity();
    transform.setOrigin( new ammo.btVector3( pos.x, pos.y, pos.z ) );
    transform.setRotation( new ammo.btQuaternion( quat.x, quat.y, quat.z, quat.w ) );
    let motionState = new ammo.btDefaultMotionState( transform );

    let colShape = new ammo.btBoxShape( new ammo.btVector3( scale.x * 0.5, scale.y * 0.5, scale.z * 0.5 ) );
    colShape.setMargin( 0.05 );

    let localInertia = new ammo.btVector3( 0, 0, 0 );
    colShape.calculateLocalInertia( mass, localInertia );

    let rbInfo = new ammo.btRigidBodyConstructionInfo( mass, motionState, colShape, localInertia );
    let body = new ammo.btRigidBody( rbInfo );
    return body;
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
