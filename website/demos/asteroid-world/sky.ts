import * as THREE from 'three';

import { GraphicEntity } from 'marble3/entity';

const faces = import.meta.glob<string>('./assets/milkyway/*.webp', { eager: true, query: '?url', import: 'default' });
const matrix = new THREE.Matrix4();
const euler = new THREE.Euler();

/* The Milky Way on a box round the camera, drawn before everything else. `scene.background` would
   encode the photograph back to sRGB and show its sky floor as the dark grey it is (10/255 on
   screen); this shader writes the decoded texel as it is, a gamma curve that puts that floor at
   1/255 and deepens the galaxy's contrast. */
export class MilkyWay extends GraphicEntity {
  /** The cube map, for `scene.environment`. */
  readonly texture = new THREE.CubeTextureLoader().load(['left', 'right', 'up', 'down', 'front', 'back'].map((f) => faces[`./assets/milkyway/${f}.webp`]));
  /** Tipped over a third of a turn; `update` drifts it slowly round every axis. */
  readonly rotation = new THREE.Euler(Math.PI / 3, 0, 0);
  private material = new THREE.ShaderMaterial({
    uniforms: { sky: { value: this.texture }, turn: { value: new THREE.Matrix3() } },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position.z = gl_Position.w;
      }`,
    // x is flipped as three flips it for a cube-texture background.
    fragmentShader: `
      uniform samplerCube sky;
      uniform mat3 turn;
      varying vec3 direction;
      void main() {
        gl_FragColor = vec4(textureCube(sky, turn * vec3(-direction.x, direction.yz)).rgb, 1.0);
      }`,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  });

  constructor() {
    super();
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.material);
    box.frustumCulled = false;
    box.renderOrder = -1;
    this.three.add(box);
    this.update();
  }

  update(delta = 0) {
    const r = this.rotation;
    const step = Math.min(delta, 0.1) * 0.005;
    r.set(r.x + step, r.y + step, r.z + step);
    // The matrix three builds from `scene.backgroundRotation` for a cube texture.
    this.material.uniforms.turn.value.setFromMatrix4(matrix.makeRotationFromEuler(euler.set(-r.x, r.y, r.z)));
  }

  dispose() {
    if (this.disposed) return;
    this.material.dispose();
    this.texture.dispose();
    super.dispose();
  }
}
