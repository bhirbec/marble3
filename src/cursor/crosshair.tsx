import * as THREE from 'three';
import { computeClosestCollision } from '../physics';

const white = [1, 1, 1];
const red = [1, 0, 0];

export default class Crosshair {
  sprite: THREE.Sprite;
  line: THREE.Line | null = null;

  constructor(size: number = 100) {
    const element = document.createElement('canvas');
    const context2d = element.getContext('2d')!;
    context2d.canvas.width = size;
    context2d.canvas.height = size;

    // Set initial style settings
    context2d.fillStyle = "#FFFFFF";
    context2d.lineWidth = 5;

    // Initial translation and rotation
    context2d.translate(size / 2, size / 2);
    context2d.rotate(Math.PI / 4);
    context2d.translate(-size / 2, -size / 2);

    // Draw crosshair segments
    for (let i = 0; i < 4; ++i) {
      context2d.beginPath();
      context2d.moveTo(size * 0.495, size * 0.45);
      context2d.lineTo(size * 0.505, size * 0.45);
      context2d.lineTo(size * 0.52, size * 0.25);
      context2d.lineTo(size * 0.48, size * 0.25);
      context2d.closePath();
      context2d.fill();
      context2d.translate(size / 2, size / 2);
      context2d.rotate(Math.PI / 2);
      context2d.translate(-size / 2, -size / 2);
    }

    // Create texture from the canvas
    const map = new THREE.CanvasTexture(context2d.canvas);
    map.anisotropy = 2;

    // Create sprite material and sprite
    const material = new THREE.SpriteMaterial({
      map: map,
      color: 0xffffff,
      fog: false,
      depthTest: false,
      transparent: true,
    });

    // Occasionally, the crosshair is rendered behind other objects. By setting the
    // renderOrder to 999, we ensure that the crosshair is always rendered on top of other objects.
    const sprite = new THREE.Sprite(material);
    sprite.renderOrder = 999;
    this.sprite = sprite;
  }

  update(camera: THREE.PerspectiveCamera) {
    // Calculate the direction the camera is facing
    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);
    direction.normalize();

    var start = new THREE.Vector3();
    camera.getWorldPosition(start);

    // Extend the direction far enough; for example, 1000 units in front
    const distance = 1000;
    let end = new THREE.Vector3().addVectors(start, direction.multiplyScalar(distance));

    const collision = computeClosestCollision(start, end);
    const color = collision !== null ? red : white;
    this.sprite.material.color.setRGB(color[0], color[1], color[2]);

    // Remove the previous line
    if (this.line !== null) {
      camera.remove(this.line);
    }

    // Transform end point to camera local space
    const localStart = new THREE.Vector3(0, 0, 0);
    const localEnd = camera.worldToLocal(collision?.position || end);
    this.line = drawLine(localStart, localEnd, 0x00ff00);
    camera.add(this.line);
  }
};

const drawLine = (start: THREE.Vector3, end: THREE.Vector3, color: number) : THREE.Line => {
  const material = new THREE.LineBasicMaterial({ color });
  const geometry = new THREE.BufferGeometry().setFromPoints([start, end]);
  const line = new THREE.Line(geometry, material);
  return line;
};
