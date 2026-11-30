import * as THREE from 'three';

const textureLoader = new THREE.TextureLoader();

/** Loads a texture for pixel art: sRGB, with nearest-neighbour filtering so texels stay sharp. */
const loadTexture = (path: string) => {
  const texture = textureLoader.load(path);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  return texture;
}

export { loadTexture };
