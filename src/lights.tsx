import * as THREE from 'three';

export interface DefaultLightsOptions {
  // Half-extent of the (square) directional-shadow frustum, in world units. The 2048^2 shadow
  // map is spread across a (2*extent)^2 footprint centered on the origin, so a smaller extent =
  // sharper shadows but a smaller covered area. Default 100 (200x200) suits large/roaming worlds
  // (minecraft, asteroid); fixed small levels (e.g. /proto's 50x50) should pass ~30 for crisp,
  // un-pixelated shadows.
  shadowExtent?: number;
  // Shadow normal bias (world units). Offsets the receiver sample along its normal to kill
  // shadow acne — but too much detaches the shadow from the contact (peter-panning), leaving a
  // lit band where objects meet the ground. Default 0.02 is safe for uneven/voxel worlds; a
  // level that's mostly a flat floor with objects sitting on it (e.g. /proto) should pass 0 so
  // contact shadows hug the base.
  shadowNormalBias?: number;
  // World point the shadow frustum is centred on. Directional shadows only cover a fixed
  // (2*shadowExtent)^2 patch; center it on the play area so an OFFSET world (built around CENTER≠0,
  // e.g. /egypt) gets covered, crisp shadows instead of edge-of-patch acne. Default: the origin.
  shadowCenter?: THREE.Vector3;
}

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
