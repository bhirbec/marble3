import * as THREE from 'three';

/* Skybox rendering. The engine is agnostic of WHICH skyboxes exist — callers pass the
   directory holding the six cube faces (see games/skyboxes.ts for the catalog). The only
   contract the engine owns is the face naming/order/format convention: six .webp faces

     <dir>/left.webp  right  up  down  front  back

   published by backend/node's upload-skybox (WebP is uniform across every theme — it
   handles both photographic skies and noise-like starfields well — so there's no
   per-skybox format to specify). */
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
