import type * as THREE from 'three';
import * as bullet from './bullet';

import type { PhysicEntity } from './entity/physic';
import { CreatePhysics, type PhysicsOptions } from './physics';

export { PhysicEntity, compoundShape, type CompoundChild, type PhysicEntityOptions } from './entity/physic';
export { convexHullShape, planeShape } from './object';

export type SimulationOptions = PhysicsOptions & {
  /** Seconds a step, every step alike. Default 1/60. */
  timeStep?: number;
  /** The most steps one `advance()` takes: past it, the simulation runs slower than the clock. Default 2, as `FPS`. */
  maxSteps?: number;
};

/** One side of a hinge: the body, and the hinge's point and direction in the body's own frame. */
export type HingeEnd = { body: PhysicEntity; pivot: THREE.Vector3Like; axis: THREE.Vector3Like };

/**
 * A Bullet world with no renderer, stepped by its owner at a fixed step: bodies, the hinges
 * between them and the clock. It owns what is added to it and frees it all in `dispose()`.
 * Import it from `marble3/simulation`, dynamically where a page must not load Bullet until it
 * simulates.
 */
export class Simulation {
  readonly world: bullet.btDiscreteDynamicsWorld;
  readonly timeStep: number;
  readonly maxSteps: number;
  /** Simulated seconds since the start. */
  time = 0;
  /** Called before every step, where forces are applied: a step clears them. */
  beforeStep?: () => void;
  /** Called after every step. */
  afterStep?: () => void;

  private readonly freeWorld: () => void;
  private readonly bodies = new Set<PhysicEntity>();
  private readonly hinges: { constraint: bullet.btHingeConstraint; bodies: PhysicEntity[] }[] = [];
  private owed = 0;
  private disposed = false;

  constructor({ timeStep = 1 / 60, maxSteps = 2, ...physics }: SimulationOptions = {}) {
    const { world, dispose } = CreatePhysics(physics);
    this.world = world;
    this.freeWorld = dispose;
    this.timeStep = timeStep;
    this.maxSteps = maxSteps;
  }

  add<T extends PhysicEntity>(entity: T): T {
    entity.registerPhysics(this.world);
    this.bodies.add(entity);
    return entity;
  }

  /** Takes a body out, with its hinges, and disposes it. */
  remove(entity: PhysicEntity) {
    for (const hinge of this.hinges.filter((h) => h.bodies.includes(entity))) this.unhinge(hinge.constraint);
    entity.unregisterPhysics(this.world);
    this.bodies.delete(entity);
    entity.dispose();
  }

  /** A hinge holding `a` to `b`, or to the world where it stands now; bodies it joins do not collide. */
  hinge(a: HingeEnd, b?: HingeEnd): bullet.btHingeConstraint {
    const v = (p: THREE.Vector3Like) => new bullet.btVector3(p.x, p.y, p.z);
    const args = [v(a.pivot), v(a.axis), ...(b ? [v(b.pivot), v(b.axis)] : [])];
    const constraint = b
      ? new bullet.btHingeConstraint(a.body.body, b.body.body, args[0], args[2], args[1], args[3])
      : new bullet.btHingeConstraint(a.body.body, args[0], args[1]);
    args.forEach((arg) => bullet.destroy(arg));
    this.world.addConstraint(constraint, true);
    this.hinges.push({ constraint, bodies: b ? [a.body, b.body] : [a.body] });
    return constraint;
  }

  unhinge(constraint: bullet.btHingeConstraint) {
    const at = this.hinges.findIndex((h) => h.constraint === constraint);
    if (at < 0) return;
    this.hinges.splice(at, 1);
    this.world.removeConstraint(constraint);
    bullet.destroy(constraint);
  }

  /** One step of `timeStep`. */
  step() {
    this.beforeStep?.();
    this.world.stepSimulation(this.timeStep, 0, this.timeStep);
    this.time += this.timeStep;
    this.afterStep?.();
  }

  /** Adds `seconds` to the time owed and takes as many whole steps of it as `maxSteps` allows; returns how many. */
  advance(seconds: number): number {
    if (this.disposed) return 0;
    this.owed = Math.min(this.owed + seconds, this.maxSteps * this.timeStep);
    let steps = 0;
    while (this.owed >= this.timeStep) {
      this.step();
      this.owed -= this.timeStep;
      steps += 1;
    }
    return steps;
  }

  /** The contact points between bodies now, and the deepest of them: negative is overlap. */
  contacts(): { points: number; deepest: number } {
    const dispatcher = this.world.getDispatcher();
    let [points, deepest] = [0, 0];
    for (let i = 0; i < dispatcher.getNumManifolds(); i++) {
      const manifold = dispatcher.getManifoldByIndexInternal(i);
      for (let j = 0; j < manifold.getNumContacts(); j++) {
        points += 1;
        deepest = Math.min(deepest, manifold.getContactPoint(j).getDistance());
      }
    }
    return { points, deepest };
  }

  get isDisposed() {
    return this.disposed;
  }

  /** Frees the hinges, then the bodies with their shapes, then the world. Idempotent. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const { constraint } of [...this.hinges]) this.unhinge(constraint);
    for (const body of [...this.bodies]) this.remove(body);
    this.freeWorld();
  }
}
