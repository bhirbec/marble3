import * as THREE from 'three';

export const defaultLights = () : THREE.Group => {
  // Create a group
  const three = new THREE.Group();

  // Create a directional light
  const sun = new THREE.DirectionalLight();
  sun.position.set(10, 50, 0);
  sun.intensity = 1.5;
  sun.castShadow = true;
  sun.shadow.camera.left = -100;
  sun.shadow.camera.right = 100;
  sun.shadow.camera.bottom = -100;
  sun.shadow.camera.top = 100;
  sun.shadow.camera.near = 0.1;
  sun.shadow.camera.far = 100;
  sun.shadow.bias = -0.0005;
  sun.shadow.mapSize.width = 1024*2;
  sun.shadow.mapSize.height = 1024*2;
  three.add(sun);

  // Create a ambient light
  const ambientLight = new THREE.AmbientLight();
  ambientLight.intensity = 0.5;
  ambientLight.castShadow = true;
  three.add(ambientLight);

  return three;
};
