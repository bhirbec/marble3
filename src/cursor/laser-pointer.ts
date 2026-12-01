import * as THREE from 'three';
import type { FPS } from '../index';
import { GraphicEntity } from '../entity';
import { raycastFromCamera } from '../physics';

/**
 * A line from the camera to the first body it looks at, or 1000 units out when there is none.
 * The line is a child of the camera; add the entity to the `FPS` so that it is updated every frame.
 */
export class LaserPointer extends GraphicEntity {
  line: THREE.Line;
  camera: THREE.Camera;

  constructor(camera: THREE.Camera, color: number = 0x00ff00) {
    super();

    // Create line
    const material = new THREE.LineBasicMaterial({ color });
    const geometry = new THREE.BufferGeometry()
    this.line = new THREE.Line(geometry, material);

    this.camera = camera;
    this.camera.add(this.line);
  }

  update(_delta: number, engine?: FPS) {
    if (!engine) return null;
    const { collision, end } = raycastFromCamera(this.camera, engine.world);

    // Transform end point to camera local space
    const localStart = new THREE.Vector3(0, 0, 0);
    const localEnd = this.camera.worldToLocal(collision?.position || end);
    this.line.geometry.setFromPoints([localStart, localEnd]);
    return null;
  }
}
