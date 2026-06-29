import * as THREE from 'three';

// Define an interface for the module structure returned by import.meta.glob for images
interface TextureModule {
  default: string;
};

// Use import.meta.glob to dynamically create import functions for image files
const textureImports = import.meta.glob('./resources/**/*.{png,jpg,jpeg}', {
  eager: true
});

export enum SkyboxTheme {
  Space = 'space',
  EpicSunSet1 = 'epic_sun_set_1',
  EpicSunSet2 = 'epic_sun_set_2',
  Milkyway = 'milkyway',
  NightSky = 'night_sky',
};

// Resolve a level-config string to a SkyboxTheme. Accepts either the enum value
// ('epic_sun_set_2') or the key ('EpicSunSet2'); falls back when missing/unknown.
export const resolveSkyboxTheme = (
  name: string | undefined,
  fallback: SkyboxTheme = SkyboxTheme.EpicSunSet2,
): SkyboxTheme => {
  if (!name) return fallback;
  if ((Object.values(SkyboxTheme) as string[]).includes(name)) return name as SkyboxTheme;
  if (name in SkyboxTheme) return SkyboxTheme[name as keyof typeof SkyboxTheme];
  return fallback;
};

export const createSkybox = (theme: SkyboxTheme,  size: number = 2000, opacity: number = 1) => {
  const regex = new RegExp(`./resources/${theme}/(left|right|up|down|front|back)\\.(png|jpg|jpeg)`);
  let filePaths = Object.keys(textureImports).filter((fileName: string) => (
    fileName.match(regex)
  ));

  // Sort the filePaths in the order of right, left, up, down, front, back
  const order = ['left', 'right', 'up', 'down', 'front', 'back'];
  filePaths = filePaths.sort((a: string, b: string) => {
    const getOrder = (name: string) => {
      const match = name.match(/(left|right|up|down|front|back)/);
      return match ? order.indexOf(match[1]) : -1;
    };
    return getOrder(a) - getOrder(b);
  });

  // Throw an error if we're missing files
  if (filePaths.length < 6) {
    const count = filePaths.length;
    const joinedPaths = filePaths.join('\n');
    throw new Error(`Skybox theme ${theme} should 6 files instead of ${count}:\n${joinedPaths}`);
  }

  const textures = new THREE.CubeTextureLoader().load(filePaths.map((filePath: string) => {
    const textureModule = textureImports[filePath];
    return (textureModule as TextureModule).default;
  }));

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
