import type * as THREE from 'three';
import type * as bullet from '../bullet';

import type { GraphicEntity } from '../entity/graphic';
import type { RayHit } from './world';

/* The boundary between a game and whatever simulates its world. An `FPS` holds one provider and
   asks it for four things: take this entity's bodies, let them go, advance one frame, shut down.
   `LocalPhysics` answers with Bullet on this page; `RemotePhysics` with a room that runs Bullet
   somewhere else and says where everything is. Entities keep their `update()`: it reads the pose
   from wherever the provider left it. */

/** The part of a game its physics reads each frame: an `FPS` is one. */
export interface PhysicsHost {
  /** Every entity in the game, by id. */
  readonly entities: { [id: string]: GraphicEntity };
  /** The fixed step, the most steps in one frame and the longest frame handed to the simulation. */
  timeStep: number;
  maxSubSteps: number;
  maxStepDelta: number;
}

export type ContactCallback<E = GraphicEntity> = (a: E, b: E) => void;

/**
 * Where a game's world is simulated. `new FPS()` makes a `LocalPhysics`; `new FPS({ physics: url })`
 * a `RemotePhysics` for the room at that address. Implement it to simulate a world anywhere else.
 */
export interface PhysicsProvider {
  /** `'local'`: bodies are simulated on this page. `'remote'`: somewhere else, and this page draws them. */
  readonly authority: 'local' | 'remote';
  /** The Bullet world, when the simulation is this page's. */
  readonly world?: bullet.btDiscreteDynamicsWorld;
  /**
   * Resolves once the world can be drawn: at once for a local one, with its first state for a
   * remote one. Rejects when it never can be, with the reason.
   */
  readonly ready: Promise<void>;
  /** Takes an entity's bodies in. `FPS.add()` calls it for every entity, with or without a body. */
  add(entity: GraphicEntity): void;
  /** Lets them go. `FPS.remove()` calls it before the entity is disposed. */
  remove(entity: GraphicEntity): void;
  /** Advances the world by one frame of `delta` seconds. The loop calls it before the entities update. */
  step(delta: number, host: PhysicsHost): void;
  /** The first body between two points, or null. Throws `UnsupportedPhysicsError` where the world is not this page's to query. */
  raycast(start: THREE.Vector3, end: THREE.Vector3): RayHit | null;
  /** Calls `callback` on every frame two entities touch. Throws `UnsupportedPhysicsError` where contacts are not this page's to see. */
  onContact(a: GraphicEntity, b: GraphicEntity, callback: ContactCallback): void;
  /** Frees everything. The entities must be removed first. */
  dispose(): void;
}

/**
 * Thrown by an operation the game's physics cannot do, instead of doing something else quietly: a
 * raycast or a contact callback against a world that is simulated in a room, a body the room does
 * not have.
 */
export class UnsupportedPhysicsError extends Error {
  constructor(readonly operation: string, why: string) {
    super(`${operation}: ${why}`);
    this.name = 'UnsupportedPhysicsError';
  }
}

/**
 * The Bullet world an entity may reach from `update(delta, engine)`, or undefined when the
 * engine's physics is not on this page. Reading `engine.world` there would throw.
 */
export const localWorld = (
  engine?: { physics?: PhysicsProvider; world?: bullet.btDiscreteDynamicsWorld },
): bullet.btDiscreteDynamicsWorld | undefined => (engine?.physics ? engine.physics.world : engine?.world);
