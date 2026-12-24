import * as THREE from 'three';
import { TOUCH_ENABLED } from 'marble3/player';
import { DesktopController } from 'marble3/player/desktop-controller';
import { MobileController } from 'marble3/player/mobile-controller';

/* The player's input, through the engine's own controllers: keys and mouse-look on a desktop, the
   stick, swipe and jump button on a touchscreen. The camera they turn is kept behind the ball. */

const DISTANCE = 6.5;
const RISE = 0.9;
const TURN = 2.2; // radians a second, on the arrow keys
const forward = new THREE.Vector3();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');

export class Controls {
  readonly touch = TOUCH_ENABLED;
  private desktop?: DesktopController;
  private mobile?: MobileController;

  /** `arena`: half the side of the floor, which the camera stays inside. */
  constructor(private camera: THREE.PerspectiveCamera, private arena: number) {
    camera.quaternion.setFromEuler(euler.set(-0.38, 0, 0));
    if (this.touch) {
      this.mobile = new MobileController(camera);
    } else {
      this.desktop = new DesktopController(camera, { lookSmoothing: 0.012 });
      // The arrows too: up and down roll, left and right turn the view, for a trackpad or a child.
      this.desktop.KEYS.push('ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight');
      // A key released while another window has the focus is never heard of: let go of them all.
      const desktop = this.desktop;
      addEventListener('blur', () => { desktop.keys = {}; });
    }
  }

  /** Faces the view along a direction in the ground plane, as when the ball is first placed. */
  face(x: number, z: number) {
    euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.camera.quaternion.setFromEuler(euler.set(euler.x, Math.atan2(-x, -z), 0));
  }

  update(delta: number) {
    (this.desktop ?? this.mobile)?.update(delta);
    const keys = this.desktop?.keys;
    const turn = keys ? (keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0) : 0;
    if (turn) {
      euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.camera.quaternion.setFromEuler(euler.set(euler.x, euler.y + turn * TURN * delta, 0));
    }
  }

  /** The direction held, in world x and z, at most 1 long. */
  direction(out: { x: number; z: number }) {
    if (this.mobile) {
      const walk = this.mobile.direction();
      out.x = walk.x;
      out.z = walk.z;
    } else {
      const keys = this.desktop!.keys;
      const ahead = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
      const side = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
      this.camera.getWorldDirection(forward).setY(0).normalize();
      out.x = forward.x * ahead - forward.z * side;
      out.z = forward.z * ahead + forward.x * side;
    }
    const length = Math.hypot(out.x, out.z);
    if (length > 1) {
      out.x /= length;
      out.z /= length;
    }
  }

  jump(): boolean {
    return (this.desktop ?? this.mobile)!.wantsJump();
  }

  /** Puts the camera behind `target`, closer when a wall or the floor is in the way. */
  follow(target: THREE.Vector3) {
    this.camera.getWorldDirection(forward);
    let distance = DISTANCE;
    const edge = this.arena - 0.6;
    for (const [at, along] of [[target.x, forward.x], [target.z, forward.z]]) {
      const reach = at - along * distance;
      if (Math.abs(reach) > edge && along !== 0) distance = Math.min(distance, (edge * Math.sign(reach) - at) / -along);
    }
    const height = target.y + RISE - forward.y * distance;
    if (height < 0.4 && forward.y > 0) distance = Math.min(distance, (target.y + RISE - 0.4) / forward.y);
    distance = Math.max(distance, 1.2);
    this.camera.position.set(target.x - forward.x * distance, target.y + RISE - forward.y * distance, target.z - forward.z * distance);
  }
}
