import * as THREE from 'three';

/**
 * Builds a skybox, a cube to add to the scene, from the six WebP images in `dir`: `left.webp`,
 * `right.webp`, `up.webp`, `down.webp`, `front.webp` and `back.webp`.
 *
 * @param dir URL of the directory, without a trailing slash.
 * @param size Edge of the cube, in world units: larger than the world, and within the camera's far plane.
 * @param opacity Below 1, the scene's background shows through.
 */
export const createSkybox = (dir: string, size: number = 2000, opacity: number = 1) => {
  // Face order matters to CubeTextureLoader — this matches the order the engine has
  // always used.
  const faces = ['left', 'right', 'up', 'down', 'front', 'back'];
  const textures = new THREE.CubeTextureLoader().load(
    faces.map((face) => `${dir}/${face}.webp`),
  );

  const geo = new THREE.BoxGeometry(size, size, size);
  const shader = {
    uniforms: {
      envMap: { type: 't', value: textures },
      opacity: { type: 'f', value: opacity },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform samplerCube envMap;
      uniform float opacity;

      varying vec3 vWorldPosition;
      void main() {
        vec3 envColor = textureCube(envMap, normalize(vWorldPosition)).rgb;
        gl_FragColor = vec4(envColor, opacity);
      }
    `
  };

  const mat = new THREE.ShaderMaterial({
    uniforms: shader.uniforms,
    vertexShader: shader.vertexShader,
    fragmentShader: shader.fragmentShader,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
  });

  return new THREE.Mesh(geo, mat);
};
