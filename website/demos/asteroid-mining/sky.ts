import * as THREE from 'three';

import { MilkyWay } from '../solar-system/sky';

/* The Solar System example's Milky Way, its photograph and shader as they are, for the SEED world:
   hung as an arch over the robot, and drawn through the film's grade (Look) so it reaches the
   screen as the Solar System example shows it. It holds still and has no stars of its own: the
   film's 9000 point stars and its slow wheel made the sky twinkle and crawl. */

// Measured on the faces by the film's sky (seed/scene/src/world/sky.ts): the galaxy's plane is the
// cube's horizontal and its bulge is 10 degrees off +x.
const POLE = new THREE.Vector3(0, 1, 0);
const CORE = new THREE.Vector3(0.985, 0, -0.173).normalize();

/*
 * The Solar System example writes the decoded texel straight to the canvas. Here the frame goes on
 * through ACES and the sRGB encoding (OutputPass), so the sky writes what those turn back into that
 * texel. It stays under the bloom's 1.2 threshold, where the brightest photographed stars would glow.
 */
const UNGRADE = /* glsl */ `
  vec3 ungrade(vec3 shown) {
    vec3 c = clamp(shown, 0.0, 0.98);
    vec3 lin = mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, vec3(lessThanEqual(c, vec3(0.04045))));
    // Inverses of three's ACESOutputMat and ACESInputMat (tonemapping_pars_fragment), worked out once.
    const mat3 fromOutput = mat3(vec3(0.64304, 0.05927, 0.00596), vec3(0.31119, 0.93144, 0.06393), vec3(0.04578, 0.00929, 0.93012));
    const mat3 fromInput = mat3(vec3(1.76474, -0.14703, -0.03634), vec3(-0.67578, 1.16025, -0.16244), vec3(-0.08896, -0.01322, 1.19877));
    vec3 y = clamp(fromOutput * lin, 0.0, 0.99);
    // RRTAndODTFit solved for its input: (v^2 + a v - b) / (c v^2 + d v + e) = y.
    vec3 p = 1.0 - 0.983729 * y, q = 0.0245786 - 0.432951 * y, r = 0.000090537 + 0.238081 * y;
    vec3 v = (sqrt(q * q + 4.0 * p * r) - q) / (2.0 * p);
    return min(0.6 * (fromInput * v), vec3(1.19));
  }
`;

export class Sky extends MilkyWay {
  /** The cube map, for `scene.environment`. */
  readonly cube: THREE.CubeTexture;
  private orient = { value: new THREE.Matrix3() };

  constructor() {
    super();
    const material = (this.three.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material;
    this.cube = material.uniforms.sky.value;
    material.uniforms.orient = this.orient;
    const lookup = 'textureCube(sky, vec3(-direction.x, direction.yz)).rgb';
    if (!material.fragmentShader.includes(lookup)) throw new Error('MilkyWay: its lookup changed; update asteroid-mining/sky.ts');
    material.fragmentShader = material.fragmentShader
      .replace('uniform samplerCube sky;', `uniform samplerCube sky;\nuniform mat3 orient;\n${UNGRADE}`)
      .replace(lookup, `ungrade(textureCube(sky, orient * vec3(-direction.x, direction.yz)).rgb)`);
    material.needsUpdate = true;
    this.arch(0, 0.4, 0);
  }

  /**
   * Hangs the galaxy as an arch over the world: highest at `azimuth` (radians from +x towards +z),
   * `rise` above the horizon there, with its bright core `along` the band from that top. The film's
   * own arch, so the band stands where it did.
   */
  arch(azimuth: number, rise: number, along: number) {
    const top = new THREE.Vector3(Math.cos(rise) * Math.cos(azimuth), Math.sin(rise), Math.cos(rise) * Math.sin(azimuth));
    const level = new THREE.Vector3(-Math.sin(azimuth), 0, Math.cos(azimuth));
    const core = top.clone().multiplyScalar(Math.cos(along)).addScaledVector(level, Math.sin(along));
    const pole = top.cross(level).normalize();
    // The lookup takes a direction with x flipped, so the frame it turns from is the mirrored one.
    core.x = -core.x;
    pole.x = -pole.x;
    const world = new THREE.Matrix4().makeBasis(core, pole, new THREE.Vector3().crossVectors(core, pole));
    const cube = new THREE.Matrix4().makeBasis(CORE, POLE, new THREE.Vector3().crossVectors(CORE, POLE));
    this.orient.value.setFromMatrix4(cube.multiply(world.transpose()));
  }

  /** The film's sky wheeled slowly; this one holds still. Kept so the game's frame loop is unchanged. */
  turn(_t?: number, _pixel?: number) {}
}
