// The deep's voxel look: one bevelled cube whose edges can light (`aGlow`), its own emissive colour
// (`aEmit`), and the light of the surface rippling over whatever faces up.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** Marble3's Arcade palette (website/.vitepress/theme/styles/tokens.css): the only accents. */
export const PINK = new THREE.Color(0xff3d8b);
export const CYAN = new THREE.Color(0x3de0ff);

export type WaterUniforms = {
  uGlowColor: { value: THREE.Color };
  uTime: { value: number };
  /** How strongly the surface's light ripples on upward faces; 0 for what the light does not reach. */
  uCaustic: { value: number };
  uGrain: { value: number };
};

export const waterUniforms = (glow: THREE.Color = PINK, caustic = 0.9, grain = 0.3): WaterUniforms => ({
  uGlowColor: { value: glow.clone() },
  uTime: { value: 0 },
  uCaustic: { value: caustic },
  uGrain: { value: grain },
});

export const cube = (bevel = 0.06) => new RoundedBoxGeometry(1, 1, 1, 1, bevel);

/** The ripple of light a moving surface throws on the floor below it: thin bright lines that drift and cross. */
export const CAUSTIC = `
  float caustic(vec2 p, float t) {
    vec2 q = p * 0.21;
    float c = 0.0;
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      q += 0.55 * vec2(sin(q.y * 1.9 + t * 0.45 + k * 1.3), cos(q.x * 1.6 - t * 0.38 + k * 2.1));
      c += pow(0.5 + 0.5 * sin(q.x * 2.3 + q.y * 1.7 + k), 6.0);
    }
    return c / 3.0;
  }`;

/**
 * A standard material taught the instance attributes and the water. Works on an instanced mesh with
 * `voxelAttributes`, and on a plain mesh, where the two attributes read as zero.
 */
export const waterMaterial = (params: THREE.MeshStandardMaterialParameters, uniforms: WaterUniforms, instanced = true) => {
  const material = new THREE.MeshStandardMaterial(params);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        ${instanced ? 'attribute float aGlow; attribute vec3 aEmit;' : ''}
        varying float vGlow;
        varying vec3 vEmit;
        varying vec3 vLocal;
        varying vec3 vWorld;
        varying float vUp;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vGlow = ${instanced ? 'aGlow' : '0.0'};
        vEmit = ${instanced ? 'aEmit' : 'vec3(0.0)'};
        vLocal = position;
        vec4 deepWorld = vec4(transformed, 1.0);
        vec3 deepNormal = objectNormal;
        #ifdef USE_INSTANCING
          deepWorld = instanceMatrix * deepWorld;
          deepNormal = mat3(instanceMatrix) * deepNormal;
        #endif
        vWorld = (modelMatrix * deepWorld).xyz;
        vUp = normalize(mat3(modelMatrix) * deepNormal).y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uGlowColor;
        uniform float uTime;
        uniform float uCaustic;
        uniform float uGrain;
        varying float vGlow;
        varying vec3 vEmit;
        varying vec3 vLocal;
        varying vec3 vWorld;
        varying float vUp;
        float deepHash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        ${CAUSTIC}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 cell = floor(vWorld * 5.0 + 0.5);
        diffuseColor.rgb *= 1.0 + uGrain * (deepHash(cell) - 0.5);
        diffuseColor.rgb *= 1.0 + uCaustic * smoothstep(0.15, 0.9, vUp) * (2.6 * caustic(vWorld.xz, uTime) - 0.25);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 a = abs(vLocal) * 2.0;
        float twoLargest = a.x + a.y + a.z - min(a.x, min(a.y, a.z));
        float edge = smoothstep(1.72, 1.93, twoLargest);
        totalEmissiveRadiance += vEmit;
        totalEmissiveRadiance += uGlowColor * vGlow * (0.06 + 3.4 * edge);`,
      );
  };
  return material;
};

/** Gives an instanced mesh its `aGlow` and `aEmit` attributes, zeroed. */
export const voxelAttributes = (mesh: THREE.InstancedMesh, count: number) => {
  const glow = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  const emit = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  glow.setUsage(THREE.DynamicDrawUsage);
  emit.setUsage(THREE.DynamicDrawUsage);
  mesh.geometry.setAttribute('aGlow', glow);
  mesh.geometry.setAttribute('aEmit', emit);
  return { glow, emit };
};
