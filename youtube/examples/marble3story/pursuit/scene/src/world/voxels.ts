// Voxels of any size in one draw: an instanced unit cube scaled per instance, coloured per instance,
// with its edges shaded in the shader (a block reads as a block at any distance, without the
// triangles a bevel costs) and an optional per-instance glow for lights and trim.
import * as THREE from 'three';

/** Marble3's own accents (website tokens): the skiff's trim and the brand. */
export const PINK = new THREE.Color(0xff3d8b);
export const CYAN = new THREE.Color(0x3de0ff);

export type Voxel = { x: number; y: number; z: number; size: number; color: THREE.Color; glow?: number };

/** A standard material taught three per-instance things: colour (three's own), `aGlow`, and edge shading. */
export const voxelMaterial = (params: THREE.MeshStandardMaterialParameters, edge = 0.35) => {
  const material = new THREE.MeshStandardMaterial(params);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uEdge = { value: edge };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;\nvarying vec3 vCube;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;\nvCube = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uEdge;\nvarying float vGlow;\nvarying vec3 vCube;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 a = abs(vCube) * 2.0;
        float twoLargest = a.x + a.y + a.z - min(a.x, min(a.y, a.z));
        // The band is a fixed share of the face, softened by the pixel's footprint so it never sparkles.
        float w = max(fwidth(twoLargest), 1e-4);
        float edge = smoothstep(1.84 - w, 1.97 + w, twoLargest);
        diffuseColor.rgb *= 1.0 - uEdge * edge;`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_INSTANCING_COLOR\ntotalEmissiveRadiance += vColor.rgb * vGlow;\n#endif');
  };
  return material;
};

/** One instanced mesh holding `voxels`, in a group's local space. */
export const voxelMesh = (voxels: Voxel[], material: THREE.Material, shadows = true) => {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, voxels.length));
  const glow = new Float32Array(Math.max(1, voxels.length));
  const m = new THREE.Matrix4();
  voxels.forEach((v, i) => {
    mesh.setMatrixAt(i, m.makeScale(v.size, v.size, v.size).setPosition(v.x, v.y, v.z));
    mesh.setColorAt(i, v.color);
    glow[i] = v.glow ?? 0;
  });
  mesh.count = voxels.length;
  geometry.setAttribute('aGlow', new THREE.InstancedBufferAttribute(glow, 1));
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
};

/** Splits voxels into meshes of nearby blocks, so the ones off screen are culled. */
export const chunked = (voxels: Voxel[], material: THREE.Material, chunk = 96, shadows = true) => {
  const groups = new Map<string, Voxel[]>();
  for (const v of voxels) {
    const key = `${Math.floor(v.x / chunk)},${Math.floor(v.z / chunk)}`;
    const g = groups.get(key);
    if (g) g.push(v);
    else groups.set(key, [v]);
  }
  const root = new THREE.Group();
  for (const g of groups.values()) root.add(voxelMesh(g, material, shadows));
  return root;
};
