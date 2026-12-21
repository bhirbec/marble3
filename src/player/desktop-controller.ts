import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

import type { PlayerInput } from './player';

const DOWN = new THREE.Vector3(0, -1, 0);
// PointerLockControls' radians per count of mouse movement, at pointerSpeed 1.
const RADIANS_PER_COUNT = 0.002;
const HALF_PI = Math.PI / 2;
const _look = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Keyboard and mouse input: WASD to walk, Space to jump (repeating while held), and mouse-look
 * through pointer lock. Pressing one of those keys, or calling `lock()`, asks for the lock; the
 * player moves only while it is held, and Esc releases it.
 */
export class DesktopController implements PlayerInput {
  /** The keys held, by `KeyboardEvent.code`. */
  keys: { [key: string]: boolean } = {};
  controls: PointerLockControls;
  camera: THREE.PerspectiveCamera;
  enabled: boolean = true;

  // Reused per-frame scratch for direction() (called every frame from Player.update).
  private _forward = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private _walk = new THREE.Vector3();

  KEYS = [
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'Space'
  ];

  /**
   * Seconds the view trails the mouse; 0 turns it on every mouse event. Above 0 each frame turns by
   * the mouse movement of one frame's worth of time that long ago, every report spread over the
   * time since the one before it. A mouse reporting at 125 Hz lands 2 or 3 reports in a 60 Hz
   * frame: turned by as they come, the view steps unevenly though the hand moves evenly. 0.012
   * covers reports 8 ms apart.
   */
  readonly lookSmoothing: number;
  // Mouse movement not yet turned, each spread over [from, to] in event time (ms).
  private pending: { from: number; to: number; yaw: number; pitch: number }[] = [];
  private lastReport = -Infinity;
  private turnedUpTo = -Infinity;

  constructor(camera: THREE.PerspectiveCamera, { lookSmoothing = 0 }: { lookSmoothing?: number } = {}) {
    this.camera = camera;
    this.lookSmoothing = lookSmoothing;
    this.controls = new PointerLockControls(camera, document.body);
    if (lookSmoothing > 0) {
      // The controls keep the lock; the turning is this controller's.
      this.controls.pointerSpeed = 0;
      document.addEventListener('mousemove', this.onMouseMove);
    }
    // Arrow handlers (stable refs) so dispose() can remove them — `.bind(this)` would make
    // a new function each time and leak the listeners.
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
  }

  /** Stops listening to the keyboard and mouse, and releases pointer lock if held. */
  dispose() {
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('mousemove', this.onMouseMove);
    this.controls.dispose();
    // PointerLockControls.dispose() only detaches listeners — it doesn't release the OS lock. Do
    // it here so the mouse cursor reappears in the next world (e.g. tic-tac-toe) without pressing Esc.
    if (document.pointerLockElement) document.exitPointerLock();
  }

  isLocked() {
    return this.controls.isLocked;
  }

  /** With `lookSmoothing`, turns the view by the mouse movement due this frame; otherwise nothing to do. */
  update(_delta: number) {
    if (this.lookSmoothing <= 0) return;
    const until = performance.now() - this.lookSmoothing * 1000;
    const from = Math.max(this.turnedUpTo, until - 100); // after a pause, no backlog to replay
    this.turnedUpTo = until;
    let yaw = 0;
    let pitch = 0;
    for (const p of this.pending) {
      const share = Math.max(0, Math.min(p.to, until) - Math.max(p.from, from)) / (p.to - p.from);
      yaw += p.yaw * share;
      pitch += p.pitch * share;
    }
    this.pending = this.pending.filter((p) => p.to > until);
    if (!yaw && !pitch) return;
    _look.setFromQuaternion(this.camera.quaternion, 'YXZ');
    _look.set(Math.max(-HALF_PI, Math.min(HALF_PI, _look.x + pitch)), _look.y + yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(_look);
  }

  private onMouseMove = (event: MouseEvent) => {
    if (!this.enabled || !this.controls.isLocked) return;
    const at = event.timeStamp;
    // A report covers the time since the one before, but no more than 20 ms after a pause.
    const from = Math.min(at - 0.5, Math.max(this.lastReport, at - 20));
    this.lastReport = at;
    this.pending.push({ from, to: at, yaw: -(event.movementX || 0) * RADIANS_PER_COUNT, pitch: -(event.movementY || 0) * RADIANS_PER_COUNT });
  };

  // Desktop jump: Space held (fires each frame it's down — the character controller only jumps when grounded).
  wantsJump() {
    return !!this.keys['Space'];
  }

  lock() {
    // PointerLockControls.lock() calls requestPointerLock() but drops the promise it returns. Modern
    // Chrome rejects that promise when the request is refused (e.g. the SecurityError thrown when
    // re-locking within the browser's cooldown right after Esc), which surfaces as an
    // "Uncaught (in promise)". Request the lock ourselves so we can swallow that benign rejection;
    // PLC still tracks isLocked via its own pointerlockchange listener.
    const el = this.controls.domElement as HTMLElement;
    try {
      const res = (el.requestPointerLock as () => Promise<void> | undefined)?.();
      // catch() rather than await: this is fire-and-forget and the rejection is expected/benign.
      if (res && typeof res.then === 'function') res.catch(() => {});
    } catch (e) {
      // Older browsers throw synchronously instead of rejecting — also benign.
      console.log('controls lock error', e);
    }
  }

  /**
   * Turns input off or on, so that typing in a dialog neither moves the player nor grabs the
   * pointer. Turning it off also drops the keys held and releases pointer lock.
   */
  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) {
      this.keys = {};
      if (this.controls.isLocked) {
        this.controls.unlock();
      }
    }
  }

  onKeyDown = (event: KeyboardEvent) => {
    if (!this.enabled || this.KEYS.indexOf(event.code) === -1) {
      return;
    }
    // Only request the lock when we don't already hold it. keydown auto-repeats and every WASD
    // tap fires this, so calling controls.lock() unconditionally spams requestPointerLock() and
    // Chrome logs "Unable to use Pointer Lock API" for the redundant requests.
    if (!this.controls.isLocked) {
      this.lock();
    }
    this.keys[event.code] = true;
  }

  onKeyUp = (event: KeyboardEvent) => {
    if (!this.enabled || this.KEYS.indexOf(event.code) === -1) {
      return;
    }
    this.keys[event.code] = false;
  }

  // Camera-relative WASD movement direction (pure math, no physics). Not normalized —
  // the caller normalizes so the controller can apply walkSpeed. Returns a reused scratch
  // vector (Player.update consumes it immediately).
  direction(): THREE.Vector3 {
    const forward = this.camera.getWorldDirection(this._forward).normalize();
    const right = this._right.crossVectors(forward, DOWN).normalize();

    const inputZ = (this.keys['KeyW'] ? 1 : 0) + (this.keys['KeyS'] ? -1 : 0);
    const inputX = (this.keys['KeyA'] ? 1 : 0) + (this.keys['KeyD'] ? -1 : 0);

    return this._walk.set(
      forward.x * inputZ + right.x * inputX,
      0,
      forward.z * inputZ + right.z * inputX,
    );
  }
}
