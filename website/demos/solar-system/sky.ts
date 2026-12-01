import * as THREE from 'three';

import { GraphicEntity } from 'marble3/entity';

const faces = import.meta.glob<string>('./assets/milkyway/*.webp', { eager: true, query: '?url', import: 'default' });

/* The Milky Way on a box round the camera, drawn before everything else. `scene.background` would
   encode the photograph back to sRGB and show its sky floor as the dark grey it is (10/255 on
   screen); this shader writes the decoded texel as it is, a gamma curve that puts that floor at
   1/255 and deepens the galaxy's contrast. */
export class MilkyWay extends GraphicEntity {
  private texture = new THREE.CubeTextureLoader().load(['left', 'right', 'up', 'down', 'front', 'back'].map((f) => faces[`./assets/milkyway/${f}.webp`]));
  private material = new THREE.ShaderMaterial({
    uniforms: { sky: { value: this.texture } },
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
      varying vec3 direction;
      void main() {
        gl_FragColor = vec4(textureCube(sky, vec3(-direction.x, direction.yz)).rgb, 1.0);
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
  }

  dispose() {
    if (this.disposed) return;
    this.material.dispose();
    this.texture.dispose();
    super.dispose();
  }
}
