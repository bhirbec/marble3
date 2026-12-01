import * as THREE from 'three';

export interface DefaultLightsOptions {
  /**
   * Half the side of the square patch that receives shadows, in world units. The 2048² shadow
   * map is spread over it, so a smaller patch gives sharper shadows. Default 100, for worlds to
   * roam; a small fixed level, such as a 50 × 50 arena, wants about 30.
   */
  shadowExtent?: number;
  /**
   * How far a shadow is pushed off the surface receiving it, in world units, to hide shadow
   * acne. Default 0.02, safe on uneven or voxel ground; pass 0 for a flat floor, so that shadows
   * touch the foot of what casts them.
   */
  shadowNormalBias?: number;
  /**
   * The point the shadow patch is centred on. Default: the origin. A world built around another
   * point must pass it, or what lies outside the patch gets no shadow.
   */
  shadowCenter?: THREE.Vector3;
}

/**
 * The standard lights as one group to add to the scene: a sun (a directional light that casts
 * shadows) and an ambient fill.
 */
export const defaultLights = ({ shadowExtent = 100, shadowNormalBias = 0.02, shadowCenter }: DefaultLightsOptions = {}) : THREE.Group => {
  // Create a group
  const three = new THREE.Group();

  // Create a directional light. Keep its angle (a fixed offset from its target) but slide the whole
  // shadow patch to sit over `shadowCenter`, so the covered area tracks the world, not the origin.
  const sun = new THREE.DirectionalLight();
  const center = shadowCenter ?? new THREE.Vector3(0, 0, 0);
  sun.position.set(center.x + 10, center.y + 50, center.z);
  sun.target.position.copy(center);
  sun.intensity = 1.5;
  sun.castShadow = true;
  // Fit the shadow frustum to the play area so the map's texels land on what's visible.
  sun.shadow.camera.left = -shadowExtent;
  sun.shadow.camera.right = shadowExtent;
  sun.shadow.camera.bottom = -shadowExtent;
  sun.shadow.camera.top = shadowExtent;
  sun.shadow.camera.near = 0.1;
  sun.shadow.camera.far = 100;
  // normalBias offsets the receiver along its normal (world units), killing shadow acne
  // without the peter-panning (detached shadow / light leak at the contact) that a negative
  // depth bias causes — so small resting objects sit on their shadow.
  sun.shadow.bias = 0;
  sun.shadow.normalBias = shadowNormalBias;
  sun.shadow.mapSize.width = 1024*2;
  sun.shadow.mapSize.height = 1024*2;
  three.add(sun);
  three.add(sun.target); // the target must be in the scene graph so its world matrix (the frustum aim) updates

  // Create a ambient light
  const ambientLight = new THREE.AmbientLight();
  ambientLight.intensity = 0.5;
  three.add(ambientLight);

  return three;
};
