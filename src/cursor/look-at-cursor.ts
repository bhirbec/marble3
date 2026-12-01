import type { FPS } from '../index';
import { GraphicEntity } from '../entity';
import { Player } from '../player';
import { raycastFromCamera } from '../physics';
import { applyStyles } from '../style';

/**
 * What `LookAtCursor` calls on the entity under the crosshair. An entity with a physics body
 * opts in by declaring `interactRange`; the callbacks are optional.
 */
export interface Interactable {
  /** How near the camera must be for the entity to take focus, in units. */
  interactRange: number;
  /** The crosshair came onto the entity. */
  onCursorEnter?(): void;
  /** The crosshair left the entity, or the cursor was turned off. */
  onCursorLeave?(): void;
  /** The entity was clicked while under the crosshair. */
  onCursorSelect?(player: Player): void;
}
const isInteractable = (e: unknown): e is Interactable =>
  typeof (e as Interactable | undefined)?.interactRange === 'number';

/**
 * The interaction cursor: a ring in the middle of the screen that focuses the `Interactable`
 * the camera looks at and selects it on a left click. Add it to the `FPS`.
 *
 * Focus goes to the nearest body on the ray, so a wall or the terrain in front of an entity
 * blocks it. The ring also aims at the choices of a `SpeechBubble` and a click picks the one
 * under it. A click on the canvas with nothing focused locks the pointer.
 */
export class LookAtCursor extends GraphicEntity {
  private crosshair: HTMLElement;
  private _focused: Interactable | null = null;
  private active = true;
  // The in-world bubble option currently under the crosshair (DOM hit-test), if any.
  private aimedOption: HTMLElement | null = null;
  // Tracks whether the crosshair is currently lit (aiming at something) so we only rewrite
  // styles when that changes. Distinct from `active` above (the cursor's on/off switch).
  private crosshairLit?: boolean;

  constructor(private player: Player) {
    super();
    this.crosshair = this.buildCrosshair();
    document.body.appendChild(this.crosshair);
    document.addEventListener('mousedown', this.onMouseDown);
  }

  dispose() {
    document.removeEventListener('mousedown', this.onMouseDown);
    this.crosshair.remove();
    super.dispose();
  }

  /** Turns the cursor on or off. Off hides the ring, leaves the focused entity and ignores clicks. */
  setActive(on: boolean) {
    this.active = on;
    this.crosshair.style.display = on ? '' : 'none';
    if (!on && this._focused) {
      this._focused.onCursorLeave?.();
      this._focused = null;
      this.setCrosshairLit(false);
    }
  }

  /* Per-frame: physics-ray-pick the closest hit under the crosshair and dispatch
     focus/blur on change. The closest hit decides, so a wall/terrain in front of a
     bot correctly occludes it; we focus the hit only if it resolves to an interactable
     entity within its interactRange. */
  update(_delta: number, engine?: FPS): void {
    if (!this.active || !engine) return;

    // 1) Aim at an in-world bubble option under the crosshair. We DOM-hit-test the
    // screen centre; the crosshair and the CSS2D overlay are pointer-events:none, so
    // elementFromPoint returns the option button when the crosshair is over one.
    // Reuse the button's own hover styling by dispatching mouseenter/mouseleave.
    const opt = this.optionUnderCrosshair();
    if (opt !== this.aimedOption) {
      this.aimedOption?.dispatchEvent(new MouseEvent('mouseleave'));
      this.aimedOption = opt;
      opt?.dispatchEvent(new MouseEvent('mouseenter'));
    }

    // 2) Focus the interactable (Bot) under the crosshair via physics raycast.
    const { collision } = raycastFromCamera(this.player.camera, engine.world);
    let nearest: Interactable | null = null;
    if (collision?.entityId) {
      const entity = engine.entities[collision.entityId];
      if (isInteractable(entity) && collision.distance <= entity.interactRange) {
        nearest = entity;
      }
    }
    if (nearest !== this._focused) {
      this._focused?.onCursorLeave?.();
      this._focused = nearest;
      nearest?.onCursorEnter?.();
    }

    // Crosshair lights up when aiming at either a menu option or a focusable entity.
    this.setCrosshairLit(!!opt || !!nearest);
  }

  private optionUnderCrosshair(): HTMLElement | null {
    const el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
    return (el?.closest('[data-bubble-option]') as HTMLElement) ?? null;
  }

  /* Ask the focused entity to open its in-world bubble menu. Unlike a modal chat,
     this keeps the crosshair and look controls active so the player can aim the
     crosshair at the menu options. */
  private openMenu() {
    this._focused?.onCursorSelect?.(this.player);
  }

  /** Selects the focused entity, as a click on it would. */
  triggerInteract() { this.openMenu(); }

  private onMouseDown = (e: MouseEvent) => {
    if (!this.active || e.button !== 0) return;
    // 1) aiming at a bubble option → pick it (fires the option's onPick).
    if (this.aimedOption) { this.aimedOption.click(); return; }
    // 2) aiming at a bot → open its in-world menu.
    if (this._focused) { this.openMenu(); return; }
    // 3) empty space on the game surface → (re)lock the pointer to look around. This listener is on
    //    the whole document, so ignore clicks on HUD/overlay chrome (e.g. the "⌂ Home" link):
    //    re-locking there is pointless and, right after Esc, throws Chrome's "cannot acquire
    //    immediately after the user has exited the lock" SecurityError.
    if (e.target instanceof HTMLCanvasElement && this.player.inputController.enabled) {
      this.player.inputController.lock();
    }
  };

  /* A small centred ring that enlarges and tints when a bot is under it.
     pointer-events:none so it never eats clicks. */
  private buildCrosshair(): HTMLElement {
    const el = document.createElement('div');
    el.setAttribute('data-testid', 'crosshair');
    applyStyles(el, {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: '10px',
      height: '10px',
      margin: '-5px 0 0 -5px',
      borderRadius: '50%',
      border: '2px solid rgba(255,255,255,0.8)',
      background: 'rgba(255,255,255,0.15)',
      boxShadow: '0 0 2px rgba(0,0,0,0.6)',
      pointerEvents: 'none',
      zIndex: '140',
      transition: 'width .1s, height .1s, margin .1s, background .1s, border-color .1s',
    });
    return el;
  }

  private setCrosshairLit(lit: boolean) {
    if (lit === this.crosshairLit) return; // skip redundant per-frame style writes
    this.crosshairLit = lit;
    const el = this.crosshair;
    if (lit) {
      el.style.width = '22px';
      el.style.height = '22px';
      el.style.margin = '-11px 0 0 -11px';
      el.style.background = 'rgba(90,209,255,0.25)';
      el.style.borderColor = 'rgba(90,209,255,0.95)';
    } else {
      el.style.width = '10px';
      el.style.height = '10px';
      el.style.margin = '-5px 0 0 -5px';
      el.style.background = 'rgba(255,255,255,0.15)';
      el.style.borderColor = 'rgba(255,255,255,0.8)';
    }
  }
}
