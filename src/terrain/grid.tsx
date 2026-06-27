import * as THREE from 'three';
import * as bullet from 'bullet-ts';

import { PhysicEntity } from '../entity';

// A flat ground plane: a static plane body (built by PhysicEntity) plus a grid helper
// for visuals. It's just an entity — add it with fps.add() and PhysicEntity wires its
// body into the world.
export class Grid extends PhysicEntity {
  width: number;

  constructor(width: number = 50) {
    const normal = new bullet.btVector3(0, 1, 0); // plane normal points up
    super({ mass: 0, shape: new bullet.btStaticPlaneShape(normal, 0) });
    this.width = width;

    const colorCenterLine = 0xff0000; // red center line
    const colorGrid = 0x00ff66; // green grid lines
    this.three.add(new THREE.GridHelper(width, width, colorCenterLine, colorGrid));
  }
};
