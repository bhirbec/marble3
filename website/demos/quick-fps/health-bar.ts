import * as THREE from 'three';

import { WorldLabel } from 'wasmotion/world-label';

/* A floating health bar that hovers over an enemy: a billboard WorldLabel (faces the camera and is
   occluded by walls) whose dark body is the track and whose coloured fill tracks a 0..1 fraction
   (green → yellow → red). Parent `mesh` under the owner, call set() when HP changes, faceCamera() each
   frame. */
export class HealthBar {
  private label: WorldLabel;

  constructor(width: number, yOffset: number) {
    this.label = new WorldLabel([128, 22], [width, width * 0.17], { billboard: true });
    this.label.mesh.position.set(0, yOffset, 0);
    this.set(1);
  }

  // The Object3D to add under the owner's group.
  get mesh(): THREE.Object3D { return this.label.mesh; }

  // Redraw the coloured fill for a 0..1 health fraction.
  set(frac: number) {
    const c = this.label.ctx, W = this.label.w, H = this.label.h;
    c.clearRect(0, 0, W, H);
    // The card body is the dark track; we draw only the coloured fill.
    c.fillStyle = frac > 0.5 ? '#4be04b' : frac > 0.25 ? '#e0c93a' : '#e04b4b';
    c.fillRect(3, 3, (W - 6) * Math.max(0, frac), H - 6);
    this.label.flush();
  }

  // Keep the bar flat-on to the camera; call each frame.
  faceCamera(camera: THREE.Camera) {
    this.label.faceCamera(camera);
  }

  dispose() {
    this.label.dispose();
  }
}
