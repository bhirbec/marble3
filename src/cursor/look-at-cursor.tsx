import type { FPS } from '../index';
import { GraphicEntity } from '../entity';
import { Player } from '../player';
import { raycastFromCamera } from '../physics';
import { applyStyles } from '../style';

// The interaction protocol this cursor dispatches on the entity it's aiming at (the sole
// dispatcher — that's why it lives here, not on GraphicEntity). Interactable entities (Bot,
// WorldGate, Collectible) listen via addEventListener; GraphicEntity is typed as an
// EventDispatcher over this map, so dispatch/listen need no casts. `cursorEnter`/`cursorLeave`
// fire as the crosshair moves onto/off the entity (hover, like pointerenter/leave); `cursorSelect`
// on a click while entered (the committed pick).
export interface CursorEvents {
  cursorEnter: {};
  cursorLeave: {};
  cursorSelect: { player: Player };
}

// Anything in the world with an `interactRange` is treated as interactable; the
// cursor never needs to know about concrete entity types (Bot, future props/doors).
export type Interactable = GraphicEntity & { interactRange: number; characterId?: string };
const isInteractable = (e: any): e is Interactable => typeof e?.interactRange === 'number';

/* The engine "look-at cursor": a DOM crosshair + click-to-interact. Added to the FPS
   world as a GraphicEntity, so its update() ticks every frame via the engine's entity
   loop (no special engine support needed). This is the canonical interaction cursor for
   interactive levels (e.g. /home); the sprite cursors in engine/cursor.tsx remain for
   shooter-style reticles (e.g. /quickfps).

   Each frame it casts a physics ray through the crosshair (the same Ammo raycast the
   sprite cursors use), resolves the closest hit back to its engine entity via the
   shape's entity id, and focuses it if it's interactable and within its interactRange
   — dispatching 'cursorEnter'/'cursorLeave' on it (the Bot turns those into a glow + hint). Because
   the ray hits the physics world, occluders (walls/terrain) correctly block focus and
   any rigid/kinematic body is pickable. A left click on the focused entity dispatches
   'cursorSelect', which opens its in-world bubble menu — crosshair and look controls stay
   active (no modal), so you then aim the crosshair at a menu option and click to pick
   it. Clicking empty space locks the pointer so you can look around. */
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

  /* The interactable currently under the crosshair, or null. Exposed only for the `__home`
     dev/test hook — nothing in the app reads it (the cursor drives focus internally). */
  get focused(): Interactable | null {
    return this._focused;
  }

  dispose() {
    document.removeEventListener('mousedown', this.onMouseDown);
    this.crosshair.remove();
    super.dispose();
  }

  /* Activate/deactivate the cursor at runtime: hides the crosshair and stops
     focusing/clicking when off (any game-specific cursor is left untouched). */
  setActive(on: boolean) {
    this.active = on;
    this.crosshair.style.display = on ? '' : 'none';
    if (!on && this._focused) {
      this._focused.dispatchEvent({ type: 'cursorLeave' });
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
      if (this._focused) this._focused.dispatchEvent({ type: 'cursorLeave' });
      this._focused = nearest;
      if (nearest) nearest.dispatchEvent({ type: 'cursorEnter' });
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
    if (!this._focused) return;
    this._focused.dispatchEvent({ type: 'cursorSelect', player: this.player });
  }

  /* Back-compat hook (e.g. tests): same as clicking a focused bot. */
  triggerInteract() { this.openMenu(); }

  private onMouseDown = (e: MouseEvent) => {
    if (!this.active || e.button !== 0) return;
    // 1) aiming at a bubble option → pick it (fires the option's onPick).
    if (this.aimedOption) { this.aimedOption.click(); return; }
    // 2) aiming at a bot → open its in-world menu.
    if (this._focused) { this.openMenu(); return; }
    // 3) empty space → (re)lock the pointer to look around.
    if (this.player.inputController.enabled) this.player.inputController.lock();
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
