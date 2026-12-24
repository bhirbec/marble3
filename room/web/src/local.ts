import * as THREE from 'three';
import * as bullet from 'marble3/bullet';
import type { FPS } from 'marble3';
import type { PhysicEntity } from 'marble3/entity';
import { computeClosestCollision } from 'marble3/physics';

import type { PlayerRules } from './protocol';

/* `?local`: the same world with nobody else in it, simulated by the page's own Bullet. The ball
   is driven by the rules the server applies (room.go, drive), from the same numbers. */

const push = new bullet.btVector3(0, 0, 0);
const from = new THREE.Vector3();
const to = new THREE.Vector3();

export class LocalBall {
  private sinceJump = 1;

  constructor(private fps: FPS, readonly ball: PhysicEntity, private rules: PlayerRules) {}

  /** Call once a frame with the direction held and whether a jump is asked for. */
  drive(x: number, z: number, jump: boolean, delta: number) {
    const { rules } = this;
    const body = this.ball.body;
    const velocity = body.getLinearVelocity();
    const vx = velocity.x();
    const vz = velocity.z();
    from.copy(this.ball.position);
    const grounded = computeClosestCollision(this.fps.world, from, to.copy(from).setY(from.y - rules.radius - 0.08)) !== null;
    this.sinceJump += delta;

    if (x !== 0 || z !== 0) {
      const accel = rules.accel * rules.mass * (grounded ? 1 : rules.airControl);
      if ((vx * x + vz * z) / Math.hypot(x, z) < rules.maxSpeed) {
        push.setValue(x * accel, 0, z * accel);
        body.applyCentralForce(push);
      }
    } else if (grounded) {
      push.setValue(-vx * rules.brake * rules.mass, 0, -vz * rules.brake * rules.mass);
      body.applyCentralForce(push);
    }
    if (jump && grounded && this.sinceJump > 0.25) {
      push.setValue(0, rules.jump * rules.mass, 0);
      body.applyCentralImpulse(push);
      this.sinceJump = 0;
    }
    body.activate(true);
  }
}

/** Puts a locally simulated body back at a pose, at rest. */
export function settle(entity: PhysicEntity, position: THREE.Vector3, quaternion: THREE.Quaternion) {
  const transform = entity.body.getWorldTransform();
  const rotation = new bullet.btQuaternion(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
  transform.setRotation(rotation);
  bullet.destroy(rotation);
  entity.body.setWorldTransform(transform);
  entity.position = position;
  push.setValue(0, 0, 0);
  entity.body.setLinearVelocity(push);
  entity.body.setAngularVelocity(push);
  entity.body.activate(true);
}
