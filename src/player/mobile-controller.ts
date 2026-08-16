import * as THREE from 'three';

import { applyStyles } from '../style';
import type { PlayerInput } from './player';

const DOWN = new THREE.Vector3(0, -1, 0);
const LOOK_SENS = 0.005; // radians of camera rotation per pixel of look-swipe
type Vec2 = { x: number; y: number };

/* Touchscreen input (phones): owns the on-screen overlay (TouchOverlay, below — left stick,
   swipe-to-look, jump button) and turns it into camera rotation + a move direction. Implements
   PlayerInput so Player drives it exactly like the desktop DesktopController. PointerLockControls needs
   a real OS pointer lock, which a touchscreen can't get, so look is driven here by writing the camera
   euler directly. */
export class MobileController implements PlayerInput {
  enabled = true; // mobile has no dialog-suspend wiring yet; always active
  private overlay = new TouchOverlay();

  // Camera yaw/pitch we integrate the look-swipe into (seeded from the camera on first use so it doesn't snap).
  private yaw = 0;
  private pitch = 0;
  private lookSeeded = false;

  // Reused per-frame scratch for direction() (called every frame from Player.update).
  private _forward = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private _walk = new THREE.Vector3();

  constructor(private camera: THREE.PerspectiveCamera) {}

  // Touch is "captured" whenever enabled — there's no pointer lock to wait for.
  isLocked() {
    return this.enabled;
  }

  // No pointer lock on a touchscreen.
  lock() {}

  // Rotate the camera from the look-swipe: the swipe accumulates raw pixel deltas (in overlay.look),
  // which we apply directly (position-based, not velocity-based → no `delta` time factor) then drain.
  update(_delta: number) {
    const look = this.overlay.look;
    if (!this.lookSeeded) {
      const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.yaw = e.y;
      this.pitch = e.x;
      this.lookSeeded = true;
    }
    if (look.x === 0 && look.y === 0) return;
    this.yaw -= look.x * LOOK_SENS;   // swipe right → turn right
    this.pitch -= look.y * LOOK_SENS; // swipe up (screen y↓) → look up
    const max = Math.PI / 2 - 0.05;
    this.pitch = Math.max(-max, Math.min(max, this.pitch));
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    look.x = 0; // drain the consumed swipe delta
    look.y = 0;
  }

  // Edge-triggered: one jump per tap of the on-screen jump button.
  wantsJump() {
    return this.overlay.consumeJump();
  }

  // Camera-relative move direction from the left stick (forward = stick-up, strafe = stick-x).
  direction(): THREE.Vector3 {
    const forward = this.camera.getWorldDirection(this._forward).normalize();
    const right = this._right.crossVectors(forward, DOWN).normalize();
    const m = this.overlay.move;
    return this._walk.set(
      forward.x * m.y + right.x * -m.x,
      0,
      forward.z * m.y + right.z * -m.x,
    );
  }

  dispose() {
    this.overlay.dispose();
  }
}

/* The on-screen touch UI for phones (the "view"): the DOM widgets a thumb actually touches. Owned and
   read each frame by MobileController (above), which turns this raw output into camera + movement:
   - left stick → move
   - swipe anywhere → look (accumulated pixels in `look`, drained each frame)
   - jump button → a queued jump (consumeJump())
   Tap-to-select needs no code here — a tap that isn't a drag synthesizes the mousedown the look-at
   cursor already handles. Removed in dispose(). The Stick/SwipeLook/JumpButton helpers below are
   private to this class. */
class TouchOverlay {
  readonly move: Vec2 = { x: 0, y: 0 };
  readonly look: Vec2 = { x: 0, y: 0 }; // accumulated swipe pixels; MobileController drains it
  private stick: Stick;
  private swipe: SwipeLook;
  private jumpBtn: JumpButton;

  constructor() {
    this.stick = new Stick(this.move);
    this.swipe = new SwipeLook(this.look);
    this.jumpBtn = new JumpButton();
    document.body.append(this.stick.el, this.jumpBtn.el);
  }

  consumeJump() {
    return this.jumpBtn.consume();
  }

  dispose() {
    this.stick.dispose();
    this.swipe.dispose();
    this.jumpBtn.dispose();
  }
}

/* The left move stick. While dragged it writes a normalized [-1..1] vector into `out` (x = right,
   y = up); released → zero. Tracks one touch by identifier, and stops the touchstart from reaching
   the document swipe-look handler so a thumb on the stick never doubles as a camera swipe. */
class Stick {
  readonly el: HTMLElement;
  private knob: HTMLElement;
  private id: number | null = null; // active touch identifier
  private cx = 0;
  private cy = 0; // base centre in screen px (set on touchstart)
  private readonly radius = 55;

  constructor(private out: Vec2) {
    this.el = document.createElement('div');
    this.el.setAttribute('data-testid', 'stick-left');
    applyStyles(this.el, {
      position: 'fixed',
      bottom: '28px',
      left: '28px',
      width: `${this.radius * 2}px`,
      height: `${this.radius * 2}px`,
      borderRadius: '50%',
      background: 'rgba(255,255,255,0.10)',
      border: '2px solid rgba(255,255,255,0.22)',
      touchAction: 'none',
      zIndex: '130',
    });
    this.knob = document.createElement('div');
    applyStyles(this.knob, {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: '54px',
      height: '54px',
      margin: '-27px 0 0 -27px',
      borderRadius: '50%',
      background: 'rgba(255,255,255,0.35)',
    });
    this.el.appendChild(this.knob);
    this.el.addEventListener('touchstart', this.onStart, { passive: false });
    this.el.addEventListener('touchmove', this.onMove, { passive: false });
    this.el.addEventListener('touchend', this.onEnd);
    this.el.addEventListener('touchcancel', this.onEnd);
  }

  private onStart = (e: TouchEvent) => {
    if (this.id !== null) return;
    e.preventDefault();
    e.stopPropagation(); // this thumb is the move stick, not a look swipe
    this.id = e.changedTouches[0].identifier;
    const r = this.el.getBoundingClientRect();
    this.cx = r.left + r.width / 2;
    this.cy = r.top + r.height / 2;
    this.onMove(e);
  };

  private onMove = (e: TouchEvent) => {
    if (this.id === null) return;
    const t = Array.from(e.changedTouches).find((x) => x.identifier === this.id);
    if (!t) return;
    e.preventDefault();
    let dx = t.clientX - this.cx;
    let dy = t.clientY - this.cy;
    const len = Math.hypot(dx, dy);
    if (len > this.radius) { dx *= this.radius / len; dy *= this.radius / len; }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.out.x = dx / this.radius;
    this.out.y = -dy / this.radius; // screen y is down → up = +y
  };

  private onEnd = (e: TouchEvent) => {
    if (this.id === null) return;
    if (!Array.from(e.changedTouches).some((x) => x.identifier === this.id)) return;
    this.id = null;
    this.out.x = 0;
    this.out.y = 0;
    this.knob.style.transform = 'translate(0,0)';
  };

  dispose() {
    this.el.remove();
  }
}

/* Camera look via swipe: a drag anywhere on the screen (no visible control) accumulates its raw pixel
   delta into `out`, which MobileController drains each frame and turns into yaw/pitch. Listens on the
   document so the whole screen is the look surface; the move stick and jump button stopPropagation
   their touchstart so they don't get treated as a swipe, and a touch that starts on a <button> is
   ignored. A pure tap (no move) is left alone → the browser still synthesizes the mousedown the
   look-at cursor uses to select whatever the centre crosshair is on. */
class SwipeLook {
  private id: number | null = null; // active swipe touch identifier
  private lastX = 0;
  private lastY = 0;

  constructor(private out: Vec2) {
    document.addEventListener('touchstart', this.onStart, { passive: false });
    document.addEventListener('touchmove', this.onMove, { passive: false });
    document.addEventListener('touchend', this.onEnd);
    document.addEventListener('touchcancel', this.onEnd);
  }

  private onStart = (e: TouchEvent) => {
    if (this.id !== null) return; // already following a swipe
    if ((e.target as HTMLElement)?.closest?.('button')) return; // leave UI buttons (e.g. ⌂ Home) alone
    const t = e.changedTouches[0];
    this.id = t.identifier;
    this.lastX = t.clientX;
    this.lastY = t.clientY;
    // No preventDefault: if this ends up a tap (no move) the browser must still fire the compat
    // mousedown the cursor listens for. We only preventDefault once it's actually a drag (onMove).
  };

  private onMove = (e: TouchEvent) => {
    if (this.id === null) return;
    const t = Array.from(e.changedTouches).find((x) => x.identifier === this.id);
    if (!t) return;
    e.preventDefault(); // it's a drag → rotate, and suppress the synthetic click so it won't select
    this.out.x += t.clientX - this.lastX;
    this.out.y += t.clientY - this.lastY;
    this.lastX = t.clientX;
    this.lastY = t.clientY;
  };

  private onEnd = (e: TouchEvent) => {
    if (this.id === null) return;
    if (!Array.from(e.changedTouches).some((x) => x.identifier === this.id)) return;
    this.id = null;
  };

  dispose() {
    document.removeEventListener('touchstart', this.onStart);
    document.removeEventListener('touchmove', this.onMove);
    document.removeEventListener('touchend', this.onEnd);
    document.removeEventListener('touchcancel', this.onEnd);
  }
}

/* A jump button, pinned to the right edge above centre (comfortable for the right thumb, opposite the
   left move stick). Presses queue a single jump (edge-triggered) that Player.update drains via
   consumeJump(). stopPropagation keeps the swipe-look handler from reading the press. */
class JumpButton {
  readonly el: HTMLButtonElement;
  private queued = false;

  constructor() {
    this.el = document.createElement('button');
    this.el.setAttribute('data-testid', 'jump-btn');
    this.el.setAttribute('aria-label', 'jump');
    this.el.textContent = '↑'; // up-arrow (jump)
    applyStyles(this.el, {
      position: 'fixed',
      right: '28px',
      top: '32%', // upper-right, within easy right-thumb reach
      transform: 'translateY(-50%)',
      width: '84px',
      height: '84px',
      borderRadius: '50%',
      background: 'rgba(255,255,255,0.14)',
      border: '2px solid rgba(255,255,255,0.30)',
      color: '#fff',
      font: '400 60px/1 system-ui, sans-serif',
      touchAction: 'none',
      zIndex: '130',
    });
    this.el.addEventListener('touchstart', this.onStart, { passive: false });
  }

  private onStart = (e: TouchEvent) => {
    e.preventDefault();
    e.stopPropagation(); // not a look swipe
    this.queued = true;
  };

  consume() {
    const q = this.queued;
    this.queued = false;
    return q;
  }

  dispose() {
    this.el.remove();
  }
}
