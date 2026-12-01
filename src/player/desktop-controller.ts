import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

import type { PlayerInput } from './player';

const DOWN = new THREE.Vector3(0, -1, 0);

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

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    this.controls = new PointerLockControls(camera, document.body);
    // Arrow handlers (stable refs) so dispose() can remove them — `.bind(this)` would make
    // a new function each time and leak the listeners.
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
  }

  /** Stops listening to the keyboard and mouse, and releases pointer lock if held. */
  dispose() {
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    this.controls.dispose();
    // PointerLockControls.dispose() only detaches listeners — it doesn't release the OS lock. Do
    // it here so the mouse cursor reappears in the next world (e.g. tic-tac-toe) without pressing Esc.
    if (document.pointerLockElement) document.exitPointerLock();
  }

  isLocked() {
    return this.controls.isLocked;
  }

  // Per-frame look is handled by PointerLockControls on mousemove, so nothing to do here.
  update(_delta: number) {}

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
