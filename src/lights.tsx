import * as THREE from 'three';

export const defaultLights = () : THREE.Group => {
  // Create a directional light
  const sun = new THREE.DirectionalLight();
  sun.position.set(0, 50, 0);
  sun.intensity = 1.5;
  sun.castShadow = true;
  sun.shadow.camera.left = -50;
  sun.shadow.camera.right = 50;
  sun.shadow.camera.bottom = -50;
  sun.shadow.camera.top = 50;
  sun.shadow.camera.near = 0.1;
  sun.shadow.camera.far = 100;
  sun.shadow.bias = -0.0005;
  sun.shadow.mapSize.width = 1024*2;
  sun.shadow.mapSize.height = 1024*2;

  // Create a ambient light
  const ambientLight = new THREE.AmbientLight();
  ambientLight.intensity = 0.5;

  const three = new THREE.Group();
  three.add(sun);
  three.add(ambientLight);
  return three;
};
