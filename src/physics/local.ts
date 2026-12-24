import type * as THREE from 'three';
import type * as bullet from '../bullet';

import type { GraphicEntity } from '../entity/graphic';
import type { PhysicsRegistrable } from '../entity/physic';
import type { ContactCallback, PhysicsHost, PhysicsProvider } from './provider';
import { CreatePhysics, computeClosestCollision, type EntityShape, type RayHit } from './world';

// Duck-typed, not `instanceof`: a hot-swapped entity module gives its classes new identities.
const isPhysicsRegistrable = (e: unknown): e is PhysicsRegistrable =>
  typeof (e as PhysicsRegistrable | undefined)?.registerPhysics === 'function';

const pairKey = (a: GraphicEntity, b: GraphicEntity) => (a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`);

/**
 * The default physics of an `FPS`: a Bullet world on this page, stepped at a fixed rate every
 * frame. Entities put their own bodies in it through `registerPhysics(world)`.
 */
export class LocalPhysics implements PhysicsProvider {
  readonly authority = 'local';
  readonly world: bullet.btDiscreteDynamicsWorld;
  readonly ready = Promise.resolve();

  private free: () => void;
  private contacts = new Map<string, ContactCallback>();

  constructor() {
    const physics = CreatePhysics();
    this.world = physics.world;
    this.free = physics.dispose;
  }

  add(entity: GraphicEntity) {
    if (isPhysicsRegistrable(entity)) entity.registerPhysics(this.world);
  }

  remove(entity: GraphicEntity) {
    if (isPhysicsRegistrable(entity)) entity.unregisterPhysics(this.world);
  }

  step(delta: number, host: PhysicsHost) {
    this.world.stepSimulation(Math.min(delta, host.maxStepDelta), host.maxSubSteps, host.timeStep);
    this.dispatchContacts(host.entities);
  }

  raycast(start: THREE.Vector3, end: THREE.Vector3): RayHit | null {
    return computeClosestCollision(this.world, start, end);
  }

  /** One callback per pair: registering the pair again, in either order, replaces it. */
  onContact(a: GraphicEntity, b: GraphicEntity, callback: ContactCallback) {
    this.contacts.set(pairKey(a, b), callback);
  }

  /** Runs the registered callbacks for the current contacts. `step()` does it after each simulation step. */
  dispatchContacts(entities: PhysicsHost['entities']) {
    // With nothing subscribed the manifold scan is skipped: a dense pile has thousands of pairs,
    // each a call into WASM, to match none.
    if (this.contacts.size === 0) return;

    const dispatcher = this.world.getDispatcher();
    const numManifolds = dispatcher.getNumManifolds();
    for (let i = 0; i < numManifolds; i++) {
      const manifold = dispatcher.getManifoldByIndexInternal(i);
      // Shapes carry their entity's id (EntityShape): setUserPointer proved unreliable for it.
      const a = entities[(manifold.getBody0().getCollisionShape() as EntityShape).getEntityId()];
      const b = entities[(manifold.getBody1().getCollisionShape() as EntityShape).getEntityId()];
      if (!a || !b) continue;
      const callback = this.contacts.get(pairKey(a, b));
      if (!callback) continue;

      const numContacts = manifold.getNumContacts();
      // A ghost object's overlap has a manifold and no contact point.
      if (numContacts === 0) {
        callback(a, b);
        continue;
      }
      for (let j = 0; j < numContacts; j++) {
        if (manifold.getContactPoint(j).getDistance() < 0) {
          callback(a, b);
          break;
        }
      }
    }
  }

  dispose() {
    this.contacts.clear();
    this.free();
  }
}
