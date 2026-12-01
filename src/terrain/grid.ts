import * as THREE from 'three';
import * as bullet from '../bullet';

import { PhysicEntity } from '../entity';

/**
 * Flat ground at y = 0. The collision plane is infinite; the grid drawn on it is `width` units
 * across, centred on the origin.
 */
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
}
