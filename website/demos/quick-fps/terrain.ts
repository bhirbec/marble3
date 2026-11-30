import * as THREE from 'three';

import { PhysicEntity  } from 'wasmotion/entity';
import { Box } from 'wasmotion/object';
import { loadTexture } from 'wasmotion/texture';

import WHITESQUARE from './assets/whitesquare.png';

// A static box world: a factory for the ground
// entities; the game adds them with fps.add(e).
export default class Terrain {
  width: number = 100; // TODO remove this?
  entities: PhysicEntity[] = [];
  // Shared by every box, so its owner frees it (entities leave materials alone).
  readonly material = boxMaterial();

  constructor() {
    const material = this.material;

    const ground = new Box({
      width: 100,
      height: 20,
      depth: 100,
      mass: 0,
      material: material,
    });
    ground.position = new THREE.Vector3(0, -12, 0)
    this.entities.push(ground);

    for (let x = -2; x <= 2; ++x) {
      for (let y = -2; y <= 2; ++y) {
        const box = new Box({
          width: 50,
          height: 20,
          depth: 50,
          mass: 0,
          material: material,
        });
        box.position = new THREE.Vector3(x * 50, randRange(-30.0, -10.0), y * 50)
        this.entities.push(box)
      }
    }

    for (let i = -3; i <= 3; ++i) {
      for (let j = -3; j <= 3; ++j) {
        if (i === 0 && j === 0) {
          continue;
        }
        const box = new Box({
          width: 8,
          height: 10,
          depth: 8,
          mass: 0,
          material: material,
        });
        box.position = new THREE.Vector3(i * 20, 1, j * 20);
        this.entities.push(box)
      }
    }
  }
}

const randRange = (a: number, b: number) => {
  return Math.random() * (b - a) + a;
};

const boxMaterial = () => {
  const texture = loadTexture(WHITESQUARE);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;

  const material = new THREE.MeshStandardMaterial({
    map: texture,
    color: 0xffffff,
    emissive: 0x000000,
    metalness: 0.5,
    roughness: 0.5,
  });

  // Extend shader functionality
  material.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    modifyVertexShader(shader);
    modifyFragmentShader(shader);
  };

  return material;
}

const modifyVertexShader = (shader: THREE.WebGLProgramParametersWithUniforms) => {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `
    #include <common>
    varying vec4 vWorldPosition;
    varying vec3 vWorldNormal;
  `);
  shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `
    #include <fog_vertex>
    vWorldPosition = worldPosition;
    vWorldNormal = inverseTransformDirection(transformedNormal, viewMatrix);
  `);
}

const modifyFragmentShader = (shader: THREE.WebGLProgramParametersWithUniforms) => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
    #include <common>
    varying vec4 vWorldPosition;
    varying vec3 vWorldNormal;
  `);
  shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
    #include <emissivemap_fragment>

    float size = 2.0;  // Adjust size to change the tiling effect
    vec2 posXY = (vWorldPosition.xy / size);
    vec2 posXZ = (vWorldPosition.xz / size);
    vec2 posYZ = (vWorldPosition.yz / size);

    vec3 weights = abs(vWorldNormal);
    weights /= dot(weights, vec3(1.0));

    vec2 coords;
    if (weights.z > max(weights.x, weights.y)) {
      coords = posXY;
    } else if (weights.y > weights.x) {
      coords = posXZ;
    } else {
      coords = posYZ;
    }

    vec3 sampledColor = texture2D(map, coords).rgb; // Using texture2D to sample texture
    vec3 linearColor = pow(sampledColor, vec3(2.2)); // Applying gamma correction

    diffuseColor.xyz = linearColor;
    metalnessFactor = 0.1 * (1.0 - linearColor.r);
    roughnessFactor = 0.5;  // Set to a fixed value for consistent material property
  `);
}
