import * as THREE from 'three';
import * as bullet from 'bullet-ts';

import { PhysicsRegistrable, GraphicEntity } from '../entity';

// A flat ground plane: a single static body plus a grid helper for visuals. It's
// just an entity — add it with fps.add() and PhysicsRegistrable wires its body in.
export class Grid extends GraphicEntity implements PhysicsRegistrable {
  width: number = 30;
  body: bullet.btRigidBody;

  constructor(width: number = 50) {
    super();
    this.width = width;

    // Create a GridHelper with color parameters
    const colorCenterLine = 0xff0000; // Red for the center line
    const colorGrid = 0x00ff66; // Green for the grid lines
    const gridHelper = new THREE.GridHelper(this.width, this.width, colorCenterLine, colorGrid);
    this.three.add(gridHelper);

    // Create the collision shape for the plane
    const normal = new bullet.btVector3(0, 1, 0); // Plane normal pointing up
    const shape = new bullet.btStaticPlaneShape(normal, 0);

    // Create the rigid body's transform (position and orientation)
    const transform = new bullet.btTransform();
    transform.setIdentity();
    transform.setOrigin(new bullet.btVector3(0, 0, 0));

    const mass = 0; // Static bodies have zero mass
    const localInertia = new bullet.btVector3(0, 0, 0); // Inertia is zero for static bodies

    const motionState = new bullet.btDefaultMotionState(transform);
    const rbInfo = new bullet.btRigidBodyConstructionInfo(mass, motionState, shape, localInertia);
    this.body = new bullet.btRigidBody(rbInfo);
  }

  registerPhysics(world: bullet.btDiscreteDynamicsWorld) {
    world.addRigidBody(this.body);
  }

  unregisterPhysics(world: bullet.btDiscreteDynamicsWorld) {
    world.removeRigidBody(this.body);
  }
};
