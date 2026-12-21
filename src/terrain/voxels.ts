import * as THREE from 'three';
import * as bullet from '../bullet';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';

import type { FPS } from '../index';
import { GraphicEntity, PhysicEntity, CharacterEntity, PhysicsRegistrable } from '../entity';

const blockSize = 1;
const halfBlockSize = blockSize * 0.5;

// A "moving body" is anything that owns a body and can move: characters (which have a
// CharacterController) and dynamic props (mass > 0). Static props (mass 0, no controller)
// and 3D-only entities (no body) are ignored. Streaming terrain materializes collision
// geometry around these so they have something to stand/land on.
//
// Duck-typed rather than `instanceof` so it survives Vite HMR: hot-swapping the entity
// module gives CharacterEntity/PhysicEntity new class identities, which makes
// `x instanceof CharacterEntity` false for already-constructed entities (and the player
// silently stops being streamed → falls through the terrain). Same reason
// isPhysicsRegistrable (index.ts) is duck-typed.
const isMovingBody = (e: unknown): e is PhysicEntity | CharacterEntity => {
  const c = e as Partial<PhysicEntity & CharacterEntity> | undefined;
  return !!c?.body && ((c.mass ?? 0) > 0 || !!c.controller);
};

/** The block types of a voxel terrain and which one each block is. */
export interface MaterialMap {
  /** A material, or six (one per face), for each block type. */
  types: { [key: string]: THREE.Material | THREE.Material[]; };
  /** The key in `types` of the block at (`x`, `y`, `z`); `terrain.heightMap` tells how deep it is. */
  getTypeAt(x: number, y: number, z: number, terrain: BaseVoxelTerrain): string;
}

/**
 * How the height map is drawn from simplex noise: the top of column (x, z) is
 * `floor(offset + magnitude × noise(x / scale, z / scale))`, never below 0. Same seed, same terrain.
 */
export type NoiseParams = {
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

/**
 * `'full'` draws the whole terrain once. `'streamed'` draws only the collision boxes currently
 * materialized around moving bodies, to see the streaming at work.
 */
export type VoxelRenderMode = 'full' | 'streamed';

abstract class BaseVoxelTerrain extends GraphicEntity {
  /** Columns along x and along z. */
  width: number;
  /** `heightMap[x][z]` is the y of the top face of that column. Empty until `generate()`. */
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

  /**
   * @param width Columns along x and along z.
   * @param materialMap Default: every block a green wireframe.
   * @param noiseParams Default: seed 122, scale 100, magnitude 20, offset 1.
   */
  constructor(width: number = 50, materialMap?: MaterialMap, noiseParams?: NoiseParams, renderMode: VoxelRenderMode = 'full') {
    super();
    this.width = width;
    this.materialMap = materialMap || this.materialMap;
    this.noiseParams = noiseParams || this.noiseParams;
    this.renderMode = renderMode;

    const rng = new RNG(this.noiseParams.seed);
    this.simplex = new SimplexNoise(rng);
  }

  /** Builds the height map and, in `'full'` mode, the meshes. Call it again after changing `noiseParams`. */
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
      const height = this.heightMap[x][z];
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

  /**
   * The collision box of a merged block: from its top down to the lowest neighbouring column, so
   * every side face that is drawn also stops what walks or falls into it. At least one block deep.
   */
  makeBody(x: number, z: number, widthX: number, lengthZ: number): bullet.btRigidBody {
    const top = this.heightMap[x][z];
    const depth = Math.max(blockSize, top - this.lowestAround(x, z, widthX, lengthZ));
    const halfExtents = new bullet.btVector3(widthX * halfBlockSize, depth / 2, lengthZ * halfBlockSize);
    const shape = new bullet.btBoxShape(halfExtents);

    const pos = new bullet.btVector3(x + widthX * halfBlockSize, top - depth / 2, z + lengthZ * halfBlockSize)

    const transform = new bullet.btTransform();
    transform.setIdentity();
    transform.setOrigin(pos);

    const motionState = new bullet.btDefaultMotionState(transform);
    const rbInfo = new bullet.btRigidBodyConstructionInfo(0, motionState, shape);
    const body = new bullet.btRigidBody(rbInfo);

    // Free the transients: Bullet has copied what it needs (the shape stored its extents,
    // the motion state copied the transform, the body holds refs to shape + motionState —
    // those are freed in destroyBodies when the body is removed).
    bullet.destroy(rbInfo);
    bullet.destroy(transform);
    bullet.destroy(pos);
    bullet.destroy(halfExtents);
    return body;
  }

  // The lowest top of the columns that border a rectangle; 0 past the terrain's edge.
  private lowestAround(x: number, z: number, widthX: number, lengthZ: number): number {
    const at = (cx: number, cz: number) => (cx < 0 || cz < 0 || cx >= this.width || cz >= this.width ? 0 : this.heightMap[cx][cz]);
    let low = Infinity;
    for (let cx = x; cx < x + widthX; cx++) low = Math.min(low, at(cx, z - 1), at(cx, z + lengthZ));
    for (let cz = z; cz < z + lengthZ; cz++) low = Math.min(low, at(x - 1, cz), at(x + widthX, cz));
    return low;
  }

  // Remove bodies from the world AND free their native (WASM) memory — the body plus its
  // motion state and (per-body) collision shape. Just removeRigidBody() leaks them.
  protected destroyBodies(world: bullet.btDiscreteDynamicsWorld, bodies: bullet.btRigidBody[]) {
    for (const body of bodies) {
      world.removeRigidBody(body);
      const motionState = body.getMotionState();
      const shape = body.getCollisionShape();
      bullet.destroy(body);
      if (motionState) bullet.destroy(motionState);
      bullet.destroy(shape);
    }
  }

  generateMeshes() {
    // Dispose the previous meshes' geometry + instance buffers before clearing, so
    // repeated regens (e.g. from a dev tweak UI) don't leak GPU memory. Materials come
    // from the shared materialMap and are intentionally NOT disposed.
    for (const child of this.three.children) {
      if (child instanceof THREE.InstancedMesh) {
        child.geometry.dispose();
        child.dispose();
      }
    }
    this.three.clear();

    // NOTE: instance buffers are sized by a heuristic (width*width*2) which under-allocates
    // for tall terrain, so some blocks are dropped/garbled. Left as-is on purpose: rendering
    // ALL visible blocks exposes that physics only exists for the top block per (x,z)
    // (makeBody), so you'd see columns you can't collide with. Fix the overflow together with
    // the collision (makeBody pillars).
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
    }

    const matrix = new THREE.Matrix4();
    for (let x = 0; x < this.width; x++) {
      for (let z = 0; z < this.width; z++) {
        let y = this.heightMap[x][z];
        while (this.isBlockVisible(x, y, z)) {
          // TODO: we pass this as an argument... does it create a circular dependency?
          const id = this.materialMap.getTypeAt(x, y, z, this);
          const mesh = meshes[id];
          matrix.setPosition(x + halfBlockSize, y - halfBlockSize, z + halfBlockSize);
          mesh.setMatrixAt(mesh.count, matrix);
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
      const top = this.heightMap[block.x][block.z];
      const depth = Math.max(blockSize, top - this.lowestAround(block.x, block.z, block.widthX, block.lengthZ));
      const geometry = new THREE.BoxGeometry(block.widthX, depth, block.lengthZ);
      const mesh = new THREE.Mesh(geometry, this.bodyMaterial);
      mesh.position.set(
        block.x + block.widthX * halfBlockSize,
        top - depth / 2,
        block.z + block.lengthZ * halfBlockSize
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.three.add(mesh);
    }
  }
}

/**
 * Block terrain from a seeded height map: `width` × `width` columns of unit blocks, from the
 * origin towards +x and +z. Call `generate()` before adding it to the world.
 *
 * Its collision is streamed. Every frame it gives each moving body (a character or a dynamic
 * body) the ground within `streamRadius` cells of it and frees the ground that body left, so
 * only terrain something can touch is in the physics world. A body that crosses more than
 * `streamRadius` cells in one frame outruns its ground. A column collides from its top down to
 * its lowest neighbour, so cliffs and dug pits have walls.
 *
 * The ground can change while it runs: `setHeight` and `lower` dig or raise a column, and the
 * collision around it is rebuilt on the next frame. Each block type draws at most 2 × `width`²
 * blocks: terrain tall enough to need more is drawn incomplete.
 */
export class VoxelTerrain extends BaseVoxelTerrain implements PhysicsRegistrable {
  // Collision bodies currently materialized around each followed entity.
  private bodiesPerEntity: { [entityId: string]: bullet.btRigidBody[] } = {};
  // The merged blocks behind those bodies, per entity — used to render the streamed
  // mesh (renderMode 'streamed').
  private blocksPerEntity: { [entityId: string]: Block[] } = {};
  // Last grid cell we streamed around, per entity — skip the rebuild while an
  // entity stays in the same cell.
  private lastCell: { [entityId: string]: { x: number, z: number } } = {};
  // The radius each entity was last streamed with, to know whose ground a changed column is in.
  private radiusOf: { [entityId: string]: number } = {};
  /**
   * Cells of collision materialized round each moving body. A body can set its own with a
   * `streamRadius` property: a small rock needs less ground round it than a walker.
   */
  streamRadius = 5;

  // Streaming adds bodies to the world itself (in update/streamAround), so registration is
  // a no-op. unregisterPhysics frees whatever is currently materialized — called by
  // FPS.remove(), so the streamed bodies don't leak when the terrain is removed/unmounted.
  registerPhysics(_world: bullet.btDiscreteDynamicsWorld) {}

  unregisterPhysics(world: bullet.btDiscreteDynamicsWorld) {
    for (const bodies of Object.values(this.bodiesPerEntity)) this.destroyBodies(world, bodies);
    this.bodiesPerEntity = {};
    this.blocksPerEntity = {};
    this.lastCell = {};
  }

  /**
   * Sets the top of column (`x`, `z`), never below 0, and rebuilds on the next frame the collision
   * of every body whose streamed ground holds it or borders it. Redrawing is the caller's: the
   * meshes `generate()` built are left as they are.
   */
  setHeight(x: number, z: number, top: number) {
    if (x < 0 || z < 0 || x >= this.width || z >= this.width) return;
    this.heightMap[x][z] = Math.max(0, Math.floor(top));
    for (const id in this.lastCell) {
      const cell = this.lastCell[id];
      // A neighbour's wall depth depends on this column too, hence the extra cell.
      const reach = (this.radiusOf[id] ?? this.streamRadius) + 1;
      if (Math.abs(cell.x - x) <= reach && Math.abs(cell.z - z) <= reach) delete this.lastCell[id];
    }
  }

  /** Takes `by` blocks off the top of column (`x`, `z`); see `setHeight`. */
  lower(x: number, z: number, by = 1) {
    if (x < 0 || z < 0 || x >= this.width || z >= this.width) return;
    this.setHeight(x, z, this.heightMap[x][z] - by);
  }

  update(_delta: number = 0, engine?: FPS): void {
    if (!engine) return;
    const world = engine.world;

    let streamed = false;
    // Ground streamed for a body that has since left the world goes with it.
    for (const id in this.bodiesPerEntity) {
      if (engine.entities[id]) continue;
      this.destroyBodies(world, this.bodiesPerEntity[id]);
      delete this.bodiesPerEntity[id];
      delete this.blocksPerEntity[id];
      delete this.lastCell[id];
      delete this.radiusOf[id];
      streamed = true;
    }
    for (const id in engine.entities) {
      const entity = engine.entities[id];
      if (!isMovingBody(entity)) continue;

      const pos = entity.position;
      const cellX = Math.floor(pos.x);
      const cellZ = Math.floor(pos.z);

      const last = this.lastCell[id];
      if (last && last.x === cellX && last.z === cellZ) continue; // same cell, nothing to do
      this.lastCell[id] = { x: cellX, z: cellZ };

      const own = (entity as { streamRadius?: number }).streamRadius;
      this.streamAround(world, id, cellX, cellZ, own ?? this.streamRadius);
      streamed = true;
    }

    // In 'streamed' mode the visible mesh mirrors the physics: redraw the union of all
    // entities' streamed blocks whenever the streamed set changed.
    if (streamed && this.renderMode === 'streamed') {
      this.generateMeshesFromBodies(Object.values(this.blocksPerEntity).flat());
    }
  }

  // Rebuild the collision bodies in a radius around (posX, posZ), replacing whatever
  // was previously materialized for this entity.
  private streamAround(world: bullet.btDiscreteDynamicsWorld, entityId: string, posX: number, posZ: number, radius: number) {
    const startX = Math.max(posX - radius, 0);
    const startZ = Math.max(posZ - radius, 0);
    const endX = Math.min(posX + radius, this.width);
    const endZ = Math.min(posZ + radius, this.width);
    this.radiusOf[entityId] = radius;

    this.destroyBodies(world, this.bodiesPerEntity[entityId] || []); // free the old set

    const blocks = Object.values(this.makeBlocks(startX, endX, startZ, endZ));
    const bodies = blocks.map(block => this.makeBody(block.x, block.z, block.widthX, block.lengthZ));
    this.bodiesPerEntity[entityId] = bodies;
    this.blocksPerEntity[entityId] = blocks;
    bodies.forEach(body => world.addRigidBody(body));
  }

  /**
   * Builds the height map and, in `'full'` mode, the meshes. Call it again after changing
   * `noiseParams`: the collision around moving bodies is rebuilt on the next frame.
   */
  generate() {
    super.generate();           // builds heightMap; renders the full mesh only in 'full' mode
    this.lastCell = {};         // force re-stream next frame
    if (this.renderMode === 'streamed') this.three.clear(); // drop any stale full mesh
  }

  /** Switches between drawing the whole terrain and drawing only the streamed collision; regenerates. */
  setRenderMode(mode: VoxelRenderMode) {
    this.renderMode = mode;
    this.generate();
  }
}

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
}
