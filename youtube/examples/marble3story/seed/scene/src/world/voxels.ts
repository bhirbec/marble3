// The series' voxel look: one bevelled cube, a rock and a metal material, and the two neon effects
// every instanced voxel can show: its own edges lit (`aGlow`) and the scan ring sweeping the ground.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** Marble3's Arcade palette (website/.vitepress/theme/styles/tokens.css): the film's only accents. */
export const PINK = new THREE.Color(0xff3d8b);
export const CYAN = new THREE.Color(0x3de0ff);
export const GOLD = new THREE.Color(0xffe14d);

export type GlowUniforms = {
  uGlowColor: { value: THREE.Color };
  uHalf: { value: number };
  /** x, z of the ring's centre, its radius and its width, in world units. */
  uScan: { value: THREE.Vector4 };
  uScanColor: { value: THREE.Color };
  uScanGain: { value: number };
  uGrain: { value: number };
};

export const glowUniforms = (half: number, grain = 0): GlowUniforms => ({
  uGlowColor: { value: PINK.clone() },
  uHalf: { value: half },
  uScan: { value: new THREE.Vector4(0, 0, -1000, 1) },
  uScanColor: { value: CYAN.clone() },
  uScanGain: { value: 0 },
  uGrain: { value: grain },
});

export const cube = (size: number, bevel = 0.07) => new RoundedBoxGeometry(size, size, size, 1, size * bevel);

/**
 * Teaches a standard material the per-instance attributes: `aGlow` lights a voxel's edges in
 * `uGlowColor`, `aEmit` is its own emissive colour, and `uScan` draws the ring on whatever it crosses.
 */
export const voxelMaterial = (params: THREE.MeshStandardMaterialParameters, uniforms: GlowUniforms) => {
  const material = new THREE.MeshStandardMaterial(params);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aGlow;
        attribute vec3 aEmit;
        varying float vGlow;
        varying vec3 vEmit;
        varying vec3 vLocal;
        varying vec3 vWorld;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vGlow = aGlow;
        vEmit = aEmit;
        vLocal = position;
        vec4 seedWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          seedWorld = instanceMatrix * seedWorld;
        #endif
        vWorld = (modelMatrix * seedWorld).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uGlowColor;
        uniform float uHalf;
        uniform vec4 uScan;
        uniform vec3 uScanColor;
        uniform float uScanGain;
        uniform float uGrain;
        varying float vGlow;
        varying vec3 vEmit;
        varying vec3 vLocal;
        varying vec3 vWorld;
        float seedHash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Speckle, so a block is rock and not a flat swatch.
        vec3 cell = floor(vWorld * 9.0 + 0.5);
        diffuseColor.rgb *= 1.0 + uGrain * (seedHash(cell) - 0.5);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 a = abs(vLocal) / uHalf;
        float twoLargest = a.x + a.y + a.z - min(a.x, min(a.y, a.z));
        float edge = smoothstep(1.74, 1.93, twoLargest);
        totalEmissiveRadiance += vEmit;
        totalEmissiveRadiance += uGlowColor * vGlow * (0.10 + 3.2 * edge);
        float ringAt = distance(vWorld.xz, uScan.xy) - uScan.z;
        float ring = exp(-(ringAt * ringAt) / (uScan.w * uScan.w));
        float wake = smoothstep(-14.0, 0.0, ringAt) * step(ringAt, 0.0);
        totalEmissiveRadiance += uScanColor * uScanGain * (ring * (0.5 + 2.6 * edge) + 0.10 * wake * edge);`,
      );
  };
  return material;
};

/** Gives an instanced mesh its `aGlow` and `aEmit` attributes, zeroed. */
export const voxelAttributes = (mesh: THREE.InstancedMesh, count: number) => {
  const glow = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  const emit = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  glow.setUsage(THREE.DynamicDrawUsage);
  mesh.geometry.setAttribute('aGlow', glow);
  mesh.geometry.setAttribute('aEmit', emit);
  return { glow, emit };
};
