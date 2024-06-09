import * as THREE from 'three';
import Ammo from 'ammo';
import { ammo } from '../ammo';
import { SimplexNoise } from 'three/examples/jsm/math/SimplexNoise.js';

import { ITerrain } from './index';

const blockSize = 1;
const halfBlockSize = blockSize * 0.5;

// TODO: rename to MaterialMap and use better hashtable interface
interface MaterialManager {
  types: { [key: string]: THREE.Material | THREE.Material[]; };
  getTypeAt(x?: number, y?: number, z?: number, terrain?: BaseVoxelTerrain): string;
};

type NoiseParams = {
  seed: number;
  scale: number;
  magnitude: number;
  offset: number;
};

type Block = {
  x: number;
  z: number;
  widthX: number;
  lengthZ: number;
  shape: Ammo.btBoxShape;
  halfExtents: Ammo.btVector3;
  body: Ammo.btRigidBody;
};

abstract class BaseVoxelTerrain {
  three: THREE.Group;
  width: number;
  heightMap: number[][] = [];
  simplex: SimplexNoise;

  noiseParams: NoiseParams = {
    seed: 122,
    scale: 100,
    magnitude: 20,
    offset: 1,
  };

  materialManager: MaterialManager = {
    types: {
      green: new THREE.MeshLambertMaterial({ color: 0x05f511, wireframe: true }),
    },
    getTypeAt(): string {
      return 'green';
    }
  }

  constructor(width: number = 50, materialManager?: MaterialManager, noiseParams?: NoiseParams) {
    this.width = width;
    this.three = new THREE.Group();
    this.materialManager = materialManager || this.materialManager;
    this.noiseParams = noiseParams || this.noiseParams;

    const rng = new RNG(this.noiseParams.seed);
    this.simplex = new SimplexNoise(rng);
  }

  public generate() {
    // TODO: turn the heightMap into its own class?
    this.heightMap = this.generateHeightMap();
    this.generateMeshes();
  }

  private generateHeightMap(): number[][] {
    const heightMap = Array.from({ length: this.width }, () => Array(this.width).fill(0));

    for (let x = 0; x < this.width; x++) {
      for (let z = 0; z < this.width; z++) {
        heightMap[x][z] = this.getHeightAt(x, z)
      }
    }

    return heightMap;
  }

  protected getHeightAt(x: number, z: number): number {
    const val = this.simplex.noise(
      x / this.noiseParams.scale,
      z / this.noiseParams.scale
    );
    const scaledVal = this.noiseParams.offset + this.noiseParams.magnitude * val;
    const height = Math.floor(scaledVal);
    return Math.max(0, height);
  }

  // TODO: we could precompute the merged blocks when the game starts and reuse
  // them instead  of creating new ones each time. This would be more efficient.
  protected makeBlocks(startX: number, endX: number, startZ: number, endZ: number): { [key: string]: Block } {
    const blocks: { [key: string]: Block } = {};
    const merged = new Array(this.width).fill(null).map(() => new Array(this.width).fill(false));

    const findLargestRectangle = (x: number, z: number): { widthX: number, lengthZ: number } => {
      let height = this.heightMap[x][z];
      let widthX = 1;
      let lengthZ = 1;

      // Find the largest rectangle with the same height and not merged along x-axis
      for (let testX = x + 1; testX < endX && this.heightMap[testX][z] === height && !merged[testX][z]; testX++) {
        widthX++;
      }

      // Find the largest rectangle with the same height and not merged along z-axis
      outerLoop: for (let testZ = z + 1; testZ < endZ; testZ++) {
        for (let testX = x; testX < x + widthX; testX++) {
          if (this.heightMap[testX][testZ] !== height || merged[testX][testZ]) {
            break outerLoop;
          }
        }
        lengthZ++;
      }

      return { widthX, lengthZ };
    };

    for (let x = startX; x < endX; x++) {
      for (let z = startZ; z < endZ; z++) {
        if (merged[x][z]) {
          continue;
        }

        const { widthX, lengthZ } = findLargestRectangle(x, z);
        blocks[`${x},${z}`] = this.makeBlock(x, z, widthX, lengthZ);

        // Mark relevant blocks as merged
        for (let markX = x; markX < x + widthX; markX++) {
          for (let markZ = z; markZ < z + lengthZ; markZ++) {
            merged[markX][markZ] = true;
          }
        }
      }
    }

    return blocks;
  }

  makeBlock(x: number, z: number, widthX: number, lengthZ: number): Block {
    const halfExtents = new ammo.btVector3(widthX * halfBlockSize, halfBlockSize, lengthZ * halfBlockSize);
    const shape = new ammo.btBoxShape(halfExtents);

    const height = this.heightMap[x][z] - halfBlockSize;
    const pos = new ammo.btVector3(x + widthX * halfBlockSize, height, z + lengthZ * halfBlockSize)

    const transform = new ammo.btTransform();
    transform.setIdentity();
    transform.setOrigin(pos);

    const motionState = new ammo.btDefaultMotionState(transform);
    const rbInfo = new ammo.btRigidBodyConstructionInfo(0, motionState, shape);
    const body = new ammo.btRigidBody(rbInfo);

    return {x, z, widthX, lengthZ, halfExtents, shape, body};
  }

  generateMeshes() {
    this.three.clear();

    // TODO: We need to know the max count of instances ahead of time. We could find the max
    // count by iterating through the terrain and counting the number of blocks. Given the
    // current implementation, it is unlikely that the max will be greater than width * width * 2.
    const maxInstancedCount = this.width * this.width * 2;

    // Use instanced mesh to improve performance.
    const meshes: { [key: string]: THREE.InstancedMesh } = {};
    const geometry = new THREE.BoxGeometry();

    for (const [id, material] of Object.entries(this.materialManager.types)) {
      const mesh = new THREE.InstancedMesh(geometry, material, maxInstancedCount);
      mesh.count = 0;
      mesh.name = id;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      meshes[id] = mesh;
    };

    const matrix = new THREE.Matrix4();
    for (let x = 0; x < this.width; x++) {
      for (let z = 0; z < this.width; z++) {
        const height = this.heightMap[x][z];
        let y = height;

        while (this.isBlockVisible(x, y, z)) {
          // TODO: we pass this as an argument... does it create a circular dependency?
          const blockId = this.materialManager.getTypeAt(x, y, z, this);
          const mesh = meshes[blockId];
          const instanceId = mesh.count;

          matrix.setPosition(x + halfBlockSize, y - halfBlockSize, z + halfBlockSize);
          mesh.setMatrixAt(instanceId, matrix);
          mesh.count++;

          y--;
        }
      }
    }
    this.three.add(...Object.values(meshes));
  }

  isBlockVisible(x: number, y: number, z: number) {
    const maxHeight = this.heightMap[x][z];

    if (y === maxHeight) {
      return true;
    }

    // Define the heights of adjacent blocks
    const leftHeight = x > 0 ? this.heightMap[x - 1][z] : -1;
    const rightHeight = x < this.width - 1 ? this.heightMap[x + 1][z] : -1;
    const backHeight = z > 0 ? this.heightMap[x][z - 1] : -1;
    const forwardHeight = z < this.width - 1 ? this.heightMap[x][z + 1] : -1;

    // Check if the current block is higher than any of the adjacent blocks
    return (
      y > leftHeight ||
      y > rightHeight ||
      y > backHeight ||
      y > forwardHeight
    );
  }

  blockTypeAt(x: number, y: number, z: number): string {
    return 'green';
  }

  protected generateMeshesFromBodies(blocks: { [key: string]: Block }) {
    this.three.clear();

    Object.values(blocks).forEach(block => {
      // block.body used to be a CANNON.Body and is now an Ammo.btRigidBody
      const body = block.body;
      const motionState = body.getMotionState();

      if (motionState) {
        // Ammo.js uses btTransform to get position and orientation
        const transform = new ammo.btTransform();
        motionState.getWorldTransform(transform);

        const pos = transform.getOrigin();
        const quat = transform.getRotation();
        const halfExtents = block.halfExtents

        const material = new THREE.MeshLambertMaterial({
          color: Math.random() * 0x080808,
          side: THREE.DoubleSide,
        });

        const geometry = new THREE.BoxGeometry(
          halfExtents.x() * 2,
          halfExtents.y() * 2,
          halfExtents.z() * 2
        );

        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(pos.x(), pos.y(), pos.z());
        mesh.quaternion.set(quat.x(), quat.y(), quat.z(), quat.w());

        this.three.add(mesh);
      }
    });
  }
};

export class VoxelTerrain extends BaseVoxelTerrain implements ITerrain {
  // keep track of the blocks per entity
  blocksPerEntity: { [entityId: string]: { [key: string]: Block } } = {};

  update(world: Ammo.btDiscreteDynamicsWorld, entityId: string, posX : number, posZ : number) {
    // This is the radius of the physical world around the player. Ideally, this should be
    // calculated based on the entity's speed and the frame rate. For simplicity, we will
    // use a constant value. TODO: this will break if the player moves too fast.

    const radius = 5;
    const startX = Math.max(posX - radius, 0);
    const startZ = Math.max(posZ - radius, 0);
    const endX = Math.min(posX + radius, this.width);
    const endZ = Math.min(posZ + radius, this.width);

    // // Remove previous blocks. TODO: this is not optimal since we
    // // could reuse some of the blocks
    const prevBlocks = this.blocksPerEntity[entityId] || {};
    Object.values(prevBlocks).forEach(block => world.removeRigidBody(block.body));

    // // Update physical world arround the enity
    const blocks = this.makeBlocks(startX, endX, startZ, endZ);
    this.blocksPerEntity[entityId] = blocks;
    Object.values(blocks).forEach(block => world.addRigidBody(block.body))

    // Update meshes from the physical world (debug only)
    // this.generateMeshesFromBodies(blocks);
  }

  // Generate meshes by only renderting the faces (it doesn't work well for now and
  // is not used in the game).
  generateMeshes0() {
    this.three.clear();

    const vertices : number[] = [];

    // Normals are vectors perpendicular to the surface of a vertex. They are crucial in
    // determining how light interacts with the surface, affecting the way it reflects
    // light and thus how it appears to the viewer. This is particularly relevant for
    // lighting calculations in rendering. Without Normals, the renderer may calculate lighting
    // based on default or automatically generated normals. This might work for simple cases
    // but can lead to incorrect lighting effects for more complex geometries
    const normals : number[] = [];

    // UV coordinates are used to map textures to the geometry. They tell the renderer
    // how to wrap a 2D texture image over a 3D model. "U" and "V" refer to the axis of
    // the 2D texture since "X", "Y", and "Z" are already used to describe the 3D object in space
    const uvs : number[] = [];

    // iterate over each face
    const voxels = this.generateVoxels();
    voxels.forEach((voxel: Voxel) => {
      voxel.faces.forEach((face: Face) => {
        // Add vertices for the two triangles that make up the face
        const [v1, v2, v3, v4] = face.vertices;
        vertices.push(...v1.toArray(), ...v2.toArray(), ...v3.toArray()); // First triangle
        vertices.push(...v1.toArray(), ...v3.toArray(), ...v4.toArray()); // Second triangle

        // Normals
        const normal = FACE_TYPES[face.orientation].normal;
        normals.push(...normal.toArray(), ...normal.toArray(), ...normal.toArray());
        normals.push(...normal.toArray(), ...normal.toArray(), ...normal.toArray());

        // UVS
        const faceUVs = FACE_TYPES[face.orientation].faceUVs;
        uvs.push(...faceUVs);
      });
    });

    // Create the merged geometry from collected vertices and normals
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); // Optional

    const material = new THREE.MeshLambertMaterial({
      color: 0x559020,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(geo, material);
    this.three.add(mesh);
  }

  generateVoxels() : Voxel[] {
    const addFace = (x: number, y: number, z: number, center: THREE.Vector3, orientation: string): Face => {
      // Top face vertices (in local block coordinates)
      const vertices: THREE.Vector3[] = [
        new THREE.Vector3(x, y + blockSize, z + blockSize),
        new THREE.Vector3(x + blockSize, y + blockSize, z + blockSize),
        new THREE.Vector3(x + blockSize, y + blockSize, z),
        new THREE.Vector3(x, y + blockSize, z),
      ];

      if (orientation !== 'top') {
        // Create a quaternion for rotation
        const rotation: THREE.Vector3 = FACE_TYPES[orientation].rotation!;
        const quaternion = new THREE.Quaternion();
        quaternion.setFromAxisAngle(rotation, Math.PI / 2);

        for (let i = 0; i < vertices.length; i++) {
          const vertex  = vertices[i];
          vertex.sub(center) // Translate to rotation center
          vertex.applyQuaternion(quaternion) // Apply rotation
          vertex.add(center); // Translate back to original position
        }
      }

      return { orientation, vertices }
    }

    const voxels: Voxel[] = [];
    const orientations = ['top', 'left', 'front', 'right', 'back'];

    for (let x = 0; x < this.width; x++) {
      for (let z = 0; z < this.width; z++) {
        const height = this.heightMap[x][z];
        const center = new THREE.Vector3(x + halfBlockSize, height + halfBlockSize, z + halfBlockSize);

        const faces: Face[] = [];
        for (let i = 0; i < orientations.length; i++) {
          const orientation = orientations[i];
          const face = addFace(x, height, z, center, orientation);
          faces.push(face);
        }

        voxels.push({ faces });
      }
    }

    return voxels;
  }
};

/* Same as VoxelTerrain but generates the physics of the terrain whole at once.
TODO: maybe we could merge this with VoxelTerrain and add a generateInFull bool parameter? */
class FullVoxelTerrain extends BaseVoxelTerrain {
  created: boolean = false;

  update(world: Ammo.btDiscreteDynamicsWorld, entityId: string, posX : number, posZ : number) {
    if (this.created) {
      return;
    }

    const blocks = this.makeBlocks(0, this.width, 0, this.width)
    Object.values(blocks).forEach(block => world.addRigidBody(block.body))
    this.created = true
  }
};

type Voxel = {
  faces: Face[];
}

type Face = {
  orientation: string
  vertices: THREE.Vector3[];
};

type FaceType = {
  rotation: THREE.Vector3 | null;
  normal: THREE.Vector3;
  faceUVs: number[];
};

const FACE_TYPES: { [key: string]: FaceType } = {
  top: {
    rotation: null,
    normal: new THREE.Vector3(0, 1, 0),
    faceUVs: [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1],
  },
  left: {
    rotation: new THREE.Vector3(0, 0, 1),
    normal: new THREE.Vector3(-1, 0, 0),
    faceUVs: [0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0],
  },
  front: {
    rotation: new THREE.Vector3(-1, 0, 0),
    normal: new THREE.Vector3(0, 0, -1),
    faceUVs: [1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 1],
  },
  right: {
    rotation: new THREE.Vector3(0, 0, -1),
    normal: new THREE.Vector3(1, 0, 0),
    faceUVs: [1, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
  },
  back: {
    rotation: new THREE.Vector3(1, 0, 0),
    normal: new THREE.Vector3(0, 0, 1),
    faceUVs: [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1],
  },
};

class RNG {
  m_w: number = 123456789;
  m_z: number = 987654321;
  mask: number = 0xffffffff;

  constructor(seed: number) {
    this.m_w = (123456789 + seed) & this.mask;
    this.m_z = (987654321 - seed) & this.mask;
  }

  random() {
    this.m_z = (36969 * (this.m_z & 65535) + (this.m_z >> 16)) & this.mask;
    this.m_w = (18000 * (this.m_w & 65535) + (this.m_w >> 16)) & this.mask;
    let result = ((this.m_z << 16) + (this.m_w & 65535)) >>> 0;
    result /= 4294937296;
    return result;
  }
};
