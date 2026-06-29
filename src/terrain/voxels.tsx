import * as THREE from 'three';
import * as bullet from 'bullet-ts';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';

import type { FPS } from '../index';
import { PhysicsRegistrable, GraphicEntity, PhysicEntity, KinematicEntity } from '../entity';

const blockSize = 1;
const halfBlockSize = blockSize * 0.5;

// A "moving body" is anything that owns a body and can move: characters (which have a
// CharacterController) and dynamic props (mass > 0). Static props (mass 0, no controller)
// and 3D-only entities (no body) are ignored. Streaming terrain materializes collision
// geometry around these so they have something to stand/land on.
//
// Duck-typed rather than `instanceof` so it survives Vite HMR: hot-swapping the entity
// module gives KinematicEntity/PhysicEntity new class identities, which makes
// `x instanceof KinematicEntity` false for already-constructed entities (and the player
// silently stops being streamed → falls through the terrain). Same reason
// isPhysicsRegistrable (engine/index.tsx) is duck-typed.
const isMovingBody = (e: any): e is PhysicEntity | KinematicEntity =>
  !!e?.body && (e.mass > 0 || !!e.controller);

interface MaterialMap {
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
};

// How a VoxelTerrain renders. 'full' draws the whole terrain mesh once (generateMeshes).
// 'streamed' draws only the collision bodies materialized around moving entities
// (generateMeshesFromBodies), so the rendered mesh exactly matches the streamed physics —
// handy for visualizing/testing the streaming.
export type VoxelRenderMode = 'full' | 'streamed';

abstract class BaseVoxelTerrain extends GraphicEntity {
  width: number;
  heightMap: number[][] = [];
  simplex: SimplexNoise;
  renderMode: VoxelRenderMode;
  // Shared material for the streamed collision-body meshes (renderMode 'streamed').
  private bodyMaterial = new THREE.MeshLambertMaterial({ color: 0x8aa1b1, side: THREE.DoubleSide });

  noiseParams: NoiseParams = {
    seed: 122,
    scale: 100,
    magnitude: 20,
    offset: 1,
  };

  materialMap: MaterialMap = {
    types: {
      green: new THREE.MeshLambertMaterial({ color: 0x05f511, wireframe: true }),
    },
    getTypeAt(): string {
      return 'green';
    }
  }

  constructor(width: number = 50, materialMap?: MaterialMap, noiseParams?: NoiseParams, renderMode: VoxelRenderMode = 'full') {
    super();
    this.width = width;
    this.materialMap = materialMap || this.materialMap;
    this.noiseParams = noiseParams || this.noiseParams;
    this.renderMode = renderMode;

    const rng = new RNG(this.noiseParams.seed);
    this.simplex = new SimplexNoise(rng);
  }

  public generate() {
    // TODO: turn the heightMap into its own class?
    this.heightMap = this.generateHeightMap();
    // 'full' renders the whole terrain now; 'streamed' renders nothing here — the meshes
    // are drawn around moving entities each frame (see VoxelTerrain.update).
    if (this.renderMode === 'full') this.generateMeshes();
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
        blocks[`${x},${z}`] = {x, z, widthX, lengthZ};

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

  makeBody(x: number, z: number, widthX: number, lengthZ: number): bullet.btRigidBody {
    const halfExtents = new bullet.btVector3(widthX * halfBlockSize, halfBlockSize, lengthZ * halfBlockSize);
    const shape = new bullet.btBoxShape(halfExtents);

    const height = this.heightMap[x][z] - halfBlockSize;
    const pos = new bullet.btVector3(x + widthX * halfBlockSize, height, z + lengthZ * halfBlockSize)

    const transform = new bullet.btTransform();
    transform.setIdentity();
    transform.setOrigin(pos);

    const motionState = new bullet.btDefaultMotionState(transform);
    const rbInfo = new bullet.btRigidBodyConstructionInfo(0, motionState, shape);
    return new bullet.btRigidBody(rbInfo);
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

    for (const [id, material] of Object.entries(this.materialMap.types)) {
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
          const id = this.materialMap.getTypeAt(x, y, z, this);
          const mesh = meshes[id];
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

  // Render one box mesh per merged collision block, sized/positioned identically to the
  // bodies makeBody() creates — so in 'streamed' mode the visible terrain IS the physics.
  // Disposes the previous meshes' geometry first (shared bodyMaterial is reused) so the
  // per-frame streaming rebuild doesn't leak GPU memory.
  protected generateMeshesFromBodies(blocks: Block[]) {
    for (const child of this.three.children) {
      if (child instanceof THREE.Mesh) child.geometry.dispose();
    }
    this.three.clear();

    for (const block of blocks) {
      const top = this.heightMap[block.x][block.z]; // collision slab spans [top-1, top]
      const geometry = new THREE.BoxGeometry(block.widthX, blockSize, block.lengthZ);
      const mesh = new THREE.Mesh(geometry, this.bodyMaterial);
      mesh.position.set(
        block.x + block.widthX * halfBlockSize,
        top - halfBlockSize,
        block.z + block.lengthZ * halfBlockSize
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.three.add(mesh);
    }
  }
};

/* Streaming terrain: an entity (added via fps.add) that materializes collision
   geometry around every moving body each frame and frees it as they move away —
   so the whole world's physics never has to exist at once. It follows the engine's
   entities automatically (no manual registration), picking up anything added later
   (e.g. orbs) on the next frame. */
export class VoxelTerrain extends BaseVoxelTerrain {
  // Collision bodies currently materialized around each followed entity.
  private bodiesPerEntity: { [entityId: string]: bullet.btRigidBody[] } = {};
  // The merged blocks behind those bodies, per entity — used to render the streamed
  // mesh (renderMode 'streamed').
  private blocksPerEntity: { [entityId: string]: Block[] } = {};
  // Last grid cell we streamed around, per entity — skip the rebuild while an
  // entity stays in the same cell.
  private lastCell: { [entityId: string]: { x: number, z: number } } = {};
  // Radius (in cells) of physics materialized around each followed entity. Ideally
  // derived from speed/framerate; constant for now. TODO: breaks if an entity moves
  // more than `radius` cells in one frame.
  private radius = 5;

  update(_delta: number = 0, engine?: FPS): null | THREE.Vector3 {
    if (!engine) return null;
    const world = engine.world;

    let streamed = false;
    for (const id in engine.entities) {
      const entity = engine.entities[id];
      if (!isMovingBody(entity)) continue;

      const pos = entity.position;
      const cellX = Math.floor(pos.x);
      const cellZ = Math.floor(pos.z);

      const last = this.lastCell[id];
      if (last && last.x === cellX && last.z === cellZ) continue; // same cell, nothing to do
      this.lastCell[id] = { x: cellX, z: cellZ };

      this.streamAround(world, id, cellX, cellZ);
      streamed = true;
    }

    // In 'streamed' mode the visible mesh mirrors the physics: redraw the union of all
    // entities' streamed blocks whenever the streamed set changed.
    if (streamed && this.renderMode === 'streamed') {
      this.generateMeshesFromBodies(Object.values(this.blocksPerEntity).flat());
    }

    return null;
  }

  // Rebuild the collision bodies in a radius around (posX, posZ), replacing whatever
  // was previously materialized for this entity.
  private streamAround(world: bullet.btDiscreteDynamicsWorld, entityId: string, posX: number, posZ: number) {
    const startX = Math.max(posX - this.radius, 0);
    const startZ = Math.max(posZ - this.radius, 0);
    const endX = Math.min(posX + this.radius, this.width);
    const endZ = Math.min(posZ + this.radius, this.width);

    const prevBodies = this.bodiesPerEntity[entityId] || [];
    prevBodies.forEach(body => world.removeRigidBody(body));

    const blocks = Object.values(this.makeBlocks(startX, endX, startZ, endZ));
    const bodies = blocks.map(block => this.makeBody(block.x, block.z, block.widthX, block.lengthZ));
    this.bodiesPerEntity[entityId] = bodies;
    this.blocksPerEntity[entityId] = blocks;
    bodies.forEach(body => world.addRigidBody(body));
  }

  // The dev UI (minecraft) tweaks noise params and calls generate() to rebuild the
  // heightMap/meshes; forget the cached cells so the next frame rematerializes the
  // physics (and, in 'streamed' mode, the mesh) from the new heightMap.
  generate() {
    super.generate();           // builds heightMap; renders the full mesh only in 'full' mode
    this.lastCell = {};         // force re-stream next frame
    if (this.renderMode === 'streamed') this.three.clear(); // drop any stale full mesh
  }

  // Switch rendering between 'full' (whole terrain) and 'streamed' (only the collision
  // bodies around entities) at runtime, re-rendering accordingly. Handy for testing.
  setRenderMode(mode: VoxelRenderMode) {
    this.renderMode = mode;
    this.generate();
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
export class FullVoxelTerrain extends BaseVoxelTerrain implements PhysicsRegistrable {
  bodies: bullet.btRigidBody[] = [];

  registerPhysics(world: bullet.btDiscreteDynamicsWorld) {
    const blocks = this.makeBlocks(0, this.width, 0, this.width)
    this.bodies = Object.values(blocks).map(block =>
      this.makeBody(block.x, block.z, block.widthX, block.lengthZ));
    this.bodies.forEach(body => world.addRigidBody(body));
  }

  unregisterPhysics(world: bullet.btDiscreteDynamicsWorld) {
    this.bodies.forEach(body => world.removeRigidBody(body));
    this.bodies = [];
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
