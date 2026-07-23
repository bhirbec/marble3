import * as THREE from 'three';

/* Skybox rendering. The engine is agnostic of WHICH skyboxes exist — callers pass the
   directory holding the six cube faces (see games/skyboxes.ts for the catalog). The only
   contract the engine owns is the face naming/order convention:

     <dir>/left.<ext>  right  up  down  front  back

   `ext` defaults to jpg; a skybox whose faces compress better in another format (e.g.
   noise-like starfields, which jpeg handles worse than png) overrides it in its spec. */
export interface SkyboxSpec {
  dir: string;
  ext?: string;
}

export const createSkybox = (spec: SkyboxSpec, size: number = 2000, opacity: number = 1) => {
  const ext = spec.ext ?? 'jpg';
  // Face order matters to CubeTextureLoader — this matches the order the engine has
  // always used.
  const faces = ['left', 'right', 'up', 'down', 'front', 'back'];
  const textures = new THREE.CubeTextureLoader().load(
    faces.map((face) => `${spec.dir}/${face}.${ext}`),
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
