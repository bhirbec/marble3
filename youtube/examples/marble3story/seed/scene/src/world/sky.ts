// The sky: ESO's Milky Way panorama on a box round the camera (the asteroid-world example's sky,
// marble3/website/demos/asteroid-world/sky.ts, lit for an HDR composer) under a field of pinpoint
// stars that follows its band. Both are directions only: nothing here has a distance to be near at.
import * as THREE from 'three';
import { GraphicEntity } from 'marble3/entity';

import { rng } from './math';

const FACES = ['left', 'right', 'up', 'down', 'front', 'back'];
// Measured on the six faces (brightness-weighted moments of every pixel's direction): the galaxy's plane
// is the cube's own horizontal, and the middle of its bright bulge is 10 degrees off +x.
const POLE = new THREE.Vector3(0, 1, 0);
const CORE = new THREE.Vector3(0.985, 0, -0.173).normalize();
const EAST = new THREE.Vector3().crossVectors(POLE, CORE);
const STARS = 9000;
const WHEEL = 0.0008; // radians a second, along the band: a held shot is never a still

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const world = new THREE.Matrix4();
const cube = new THREE.Matrix4();
const spin = new THREE.Matrix4();

export class Sky extends GraphicEntity {
  /** The cube map, for `scene.environment`. */
  readonly texture = new THREE.CubeTextureLoader().load(FACES.map((f) => `./sky/milkyway/${f}.webp`));
  /** How bright the photograph is drawn. At 3 its bulge was as bright as the sunlit ground and read as a cloud behind the hills. */
  gain = 2.3;
  private placed = new THREE.Matrix4();
  private material = new THREE.ShaderMaterial({
    uniforms: { sky: { value: this.texture }, turn: { value: new THREE.Matrix3() }, gain: { value: 1 } },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position.z = gl_Position.w;
      }`,
    // x is flipped as three flips it for a cube-texture background. The curve takes the photograph's grey
    // floor to black, and half its colour with it: brown dust in full colour is a nebula, not a far band.
    fragmentShader: `
      uniform samplerCube sky;
      uniform mat3 turn;
      uniform float gain;
      varying vec3 direction;
      void main() {
        vec3 c = textureCube(sky, turn * vec3(-direction.x, direction.yz), 0.4).rgb;
        c = pow(c, vec3(1.7)) * gain;
        c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 0.55) * vec3(0.94, 0.98, 1.08);
        gl_FragColor = vec4(c / (1.0 + 1.5 * c), 1.0);
      }`,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  });
  private stars: THREE.Points;
  private starMaterial: THREE.ShaderMaterial;

  constructor() {
    super();
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.material);
    box.frustumCulled = false;
    box.renderOrder = -2;
    this.three.add(box);

    // Stars in the photograph's own frame: two in three along its band, thickest round the bulge.
    const random = rng(1460);
    const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    const position = new Float32Array(STARS * 3);
    const tint = new Float32Array(STARS * 3);
    const size = new Float32Array(STARS);
    for (let i = 0; i < STARS; i++) {
      const kind = random();
      if (kind < 0.34) {
        do a.set(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1);
        while (a.lengthSq() > 1 || a.lengthSq() < 0.01);
        a.normalize();
      } else {
        const bulge = kind > 0.72;
        const lon = bulge ? 0.42 * normal() : random() * Math.PI * 2;
        const lat = (bulge ? 0.13 : 0.09) * normal();
        a.copy(CORE).multiplyScalar(Math.cos(lat) * Math.cos(lon)).addScaledVector(EAST, Math.cos(lat) * Math.sin(lon)).addScaledVector(POLE, Math.sin(lat));
      }
      position.set([a.x, a.y, a.z], i * 3);
      // Few bright ones, a great many faint: brightness falls off steeply.
      const r = random();
      const light = 0.1 + 0.6 * r ** 3 + 6 * r ** 60;
      const warm = random();
      tint.set([light * (0.85 + 0.3 * warm), light * 0.95, light * (1.15 - 0.3 * warm)], i * 3);
      size[i] = 0.75 + 0.25 * random() + 0.9 * r ** 60;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(size, 1));
    this.starMaterial = new THREE.ShaderMaterial({
      uniforms: { back: { value: new THREE.Matrix3() }, pixel: { value: 1 }, gain: { value: 1 } },
      // The inverse of the photograph's lookup, flip included, so a star stays on the pixel it was placed over.
      vertexShader: `
        attribute vec3 tint;
        attribute float size;
        uniform mat3 back;
        uniform float pixel;
        varying vec3 vTint;
        void main() {
          vTint = tint;
          vec3 way = back * position;
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vec3(-way.x, way.yz), 1.0);
          gl_Position.z = gl_Position.w;
          gl_PointSize = size * pixel;
        }`,
      fragmentShader: `
        uniform float gain;
        varying vec3 vTint;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vTint * gain * smoothstep(1.0, 0.15, d), 1.0);
        }`,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.stars = new THREE.Points(geometry, this.starMaterial);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -1;
    this.three.add(this.stars);
    this.arch(0, 0.4, 0);
    this.turn(0);
  }

  /**
   * Hangs the galaxy as an arch over the world: highest at `azimuth` (radians from +x towards +z),
   * `rise` above the horizon there, with its bright core `along` the band from that top. An arch
   * stands clear of the ground across a whole frame; a core set on the horizon looks like it is
   * rising from behind the next hill.
   */
  arch(azimuth: number, rise: number, along: number) {
    const top = a.set(Math.cos(rise) * Math.cos(azimuth), Math.sin(rise), Math.cos(rise) * Math.sin(azimuth));
    const level = b.set(-Math.sin(azimuth), 0, Math.cos(azimuth));
    const core = c.copy(top).multiplyScalar(Math.cos(along)).addScaledVector(level, Math.sin(along));
    const pole = top.cross(level).normalize();
    // The lookup takes a direction with x flipped, so the frame it turns from is the mirrored one.
    core.x = -core.x;
    pole.x = -pole.x;
    world.makeBasis(core, pole, b.crossVectors(core, pole));
    cube.makeBasis(CORE, POLE, a.crossVectors(CORE, POLE));
    this.placed.multiplyMatrices(cube, world.transpose());
  }

  /** The sky at scene time `t`; `pixel` is the device's pixels per CSS pixel, so a star is as small on any window. */
  turn(t: number, pixel = 1) {
    world.multiplyMatrices(spin.makeRotationAxis(POLE, WHEEL * t), this.placed);
    this.material.uniforms.turn.value.setFromMatrix4(world);
    this.starMaterial.uniforms.back.value.setFromMatrix4(world.transpose());
    this.material.uniforms.gain.value = this.gain;
    this.starMaterial.uniforms.gain.value = 1;
    this.starMaterial.uniforms.pixel.value = pixel;
  }

  dispose() {
    if (this.disposed) return;
    this.material.dispose();
    this.starMaterial.dispose();
    this.texture.dispose();
    super.dispose();
  }
}
