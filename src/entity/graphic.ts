import * as THREE from 'three';

import type { FPS } from '../index';

/* TODO: rename to 3DEntity */
/**
 * The base of everything an `FPS` holds: a scene node to hang visuals on, a unique id, and the
 * two hooks the engine calls, `update()` every frame and `dispose()` on removal. It has no
 * physics (see `PhysicEntity`) and is not interactive unless it implements `Interactable`.
 */
export class GraphicEntity {
  /**
   * Unique per entity. Keys `FPS.entities`, and is stamped on collision shapes so a ray or
   * contact hit resolves back to its entity.
   */
  id: string;
  /** The entity's node in the scene; `FPS.add()` puts it there. Add your meshes under it. */
  three: THREE.Group = new THREE.Group();
  protected disposed = false;

  constructor() {
    this.id = crypto.randomUUID();
  }

  /**
   * Frees the geometry and instance buffers under `three` and takes it out of the scene.
   * Idempotent. Materials and textures are not freed, since they are often shared: dispose your
   * own. A subclass frees what else it owns, then calls `super.dispose()`.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.three.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose?.();
      if (obj instanceof THREE.InstancedMesh) obj.dispose(); // instance buffers
    });
    this.three.removeFromParent();
  }

  /**
   * Called every frame the world is not paused, with the seconds since the last frame and the
   * `FPS` the entity lives in (for its `world` and `entities`).
   */
  update(_delta: number = 0, _engine?: FPS): void {
  }
}
