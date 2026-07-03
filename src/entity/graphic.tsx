import * as THREE from 'three';

import type { FPS } from '../index';

/* TODO: rename to 3DEntity */
// A plain scene-graph entity. Interaction is opt-in via the `Interactable` interface (see the
// look-at cursor) — an entity that wants to be focused/clicked declares `interactRange` + the
// on-cursor methods, exactly like PhysicEntity opts into `PhysicsRegistrable`. The base stays
// unaware of both.
export class GraphicEntity {
  id: string;
  three: THREE.Group = new THREE.Group();
  protected disposed = false;

  constructor() {
    // Unique per entity — keys `engine.entities[id]` and is stamped on the collision
    // shape (setEntityId) for raycast/collision resolution, so it must never collide.
    this.id = crypto.randomUUID();
  }

  // Free this entity's resources. Base: dispose Three geometry + InstancedMesh instance
  // buffers and detach from the scene graph. Idempotent. Subclasses override to also free
  // their native (Ammo) objects, then call super.dispose().
  //
  // NOTE: materials are intentionally NOT disposed — they're often shared or module-level
  // singletons (e.g. minecraft's materialManager), so disposing them would break a later
  // remount. Geometry is per-entity/instance and safe to free.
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

  // Per-frame hook. The engine hands itself in so entities that need the physics
  // world or the entity list (raycasting cursors, streaming terrain…) read them off
  // `engine` (engine.world / engine.entities) instead of reaching for a global.
  update(_delta: number = 0, _engine?: FPS): void {
  }
};
