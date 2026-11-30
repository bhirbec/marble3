import { applyStyles } from 'wasmotion/style';
import { TOUCH_ENABLED } from 'wasmotion/player';

/* Callbacks the combat controller wires to the HUD's interactive bits. */
export interface CombatHudHandlers {
  onRestart: () => void;   // game-over overlay clicked
  onFireDown: () => void;  // touch FIRE button pressed (hold to auto-fire)
  onFireUp: () => void;    // touch FIRE button released
  onWeapon: () => void;    // touch weapon-switch button tapped
}

/* All of the game's screen UI: the top wave/gun panel, the bottom health bar, the hit marker, the
   damage vignette, the game-over overlay, and — on touchscreens — the on-screen FIRE + weapon-switch
   buttons. A dumb renderer/input surface: the combat controller owns the game state and calls the
   setters to reflect it; interactions come back via the handler callbacks. */
export class CombatHud {
  private panel: HTMLElement;
  private hpWrap: HTMLElement;
  private hpFill: HTMLElement;
  private hpText: HTMLElement;
  private vignette: HTMLElement;
  private hitMark: HTMLElement;
  private overlay: HTMLElement;
  private fireBtn?: HTMLButtonElement;   // touch only
  private weaponBtn?: HTMLButtonElement; // touch only

  constructor(container: HTMLElement, handlers: CombatHudHandlers) {
    // Wave/gun panel, top-centre, under the play page's bar.
    this.panel = document.createElement('div');
    applyStyles(this.panel, {
      position: 'absolute',
      top: '64px',
      left: '50%',
      transform: 'translateX(-50%)',
      padding: '6px 14px',
      borderRadius: '10px',
      background: 'rgba(18,18,26,0.85)',
      color: '#fff',
      font: '700 15px/1.4 system-ui, sans-serif',
      border: '1px solid rgba(255,255,255,0.22)',
      textAlign: 'center',
      pointerEvents: 'none',
      zIndex: '140',
    });
    container.appendChild(this.panel);

    // Player health bar, bottom-centre; on phones under the panel, clear of the stick and FIRE.
    this.hpWrap = document.createElement('div');
    applyStyles(this.hpWrap, {
      position: 'absolute',
      ...(TOUCH_ENABLED ? { top: '172px' } : { bottom: '24px' }),
      left: '50%',
      transform: 'translateX(-50%)',
      width: 'min(320px, 60vw)',
      height: '24px',
      borderRadius: '12px',
      background: 'rgba(18,18,26,0.85)',
      border: '1px solid rgba(255,255,255,0.22)',
      overflow: 'hidden',
      pointerEvents: 'none',
      zIndex: '140',
    });
    this.hpFill = document.createElement('div');
    applyStyles(this.hpFill, {
      position: 'absolute',
      left: '0',
      top: '0',
      bottom: '0',
      width: '100%',
      background: '#4be04b',
      transition: 'width .12s, background .12s',
    });
    this.hpText = document.createElement('div');
    applyStyles(this.hpText, {
      position: 'absolute',
      inset: '0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      color: '#fff',
      font: '700 13px/1 system-ui, sans-serif',
      textShadow: '0 1px 2px rgba(0,0,0,0.6)',
    });
    this.hpWrap.appendChild(this.hpFill);
    this.hpWrap.appendChild(this.hpText);
    container.appendChild(this.hpWrap);

    // Red damage vignette, flashed when the player is bitten.
    this.vignette = document.createElement('div');
    applyStyles(this.vignette, {
      position: 'absolute',
      inset: '0',
      pointerEvents: 'none',
      zIndex: '139',
      opacity: '0',
      transition: 'opacity .35s ease-out',
      background: 'radial-gradient(ellipse at center, rgba(255,0,0,0) 45%, rgba(255,0,0,0.55) 100%)',
    });
    container.appendChild(this.vignette);

    // Hit marker: a red ✕ flashed at screen centre when a shot connects with an enemy.
    this.hitMark = document.createElement('div');
    this.hitMark.textContent = '✕';
    applyStyles(this.hitMark, {
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%,-50%)',
      color: '#ff5555',
      font: '700 26px/1 system-ui, sans-serif',
      pointerEvents: 'none',
      zIndex: '141',
      opacity: '0',
      transition: 'opacity .05s',
    });
    container.appendChild(this.hitMark);

    // Game-over overlay (hidden until the player dies); click anywhere on it to restart.
    this.overlay = document.createElement('div');
    applyStyles(this.overlay, {
      position: 'absolute',
      inset: '0',
      display: 'none',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '10px',
      textAlign: 'center',
      background: 'rgba(0,0,0,0.72)',
      color: '#fff',
      font: '700 20px/1.5 system-ui, sans-serif',
      cursor: 'pointer',
      zIndex: '150',
    });
    this.overlay.addEventListener('mousedown', (e) => { e.stopPropagation(); handlers.onRestart(); });
    container.appendChild(this.overlay);

    // On phones there's no mouse/keyboard, so add on-screen FIRE + weapon-switch buttons (right side,
    // alongside the engine's jump button). They're <button>s, which the look-swipe handler ignores.
    if (TOUCH_ENABLED) this.buildTouchControls(container, handlers);
  }

  private buildTouchControls(container: HTMLElement, handlers: CombatHudHandlers) {
    // Big FIRE button, bottom-right — the primary right-thumb action. Hold to auto-fire.
    this.fireBtn = document.createElement('button');
    this.fireBtn.textContent = 'FIRE';
    this.fireBtn.setAttribute('aria-label', 'fire');
    applyStyles(this.fireBtn, {
      position: 'absolute',
      right: '32px',
      bottom: '40px',
      width: '104px',
      height: '104px',
      borderRadius: '50%',
      background: 'rgba(255,70,70,0.20)',
      border: '2px solid rgba(255,120,120,0.55)',
      color: '#fff',
      font: '700 19px/1 system-ui, sans-serif',
      touchAction: 'none',
      zIndex: '141',
    });
    this.fireBtn.addEventListener('touchstart', (e) => { e.preventDefault(); handlers.onFireDown(); }, { passive: false });
    this.fireBtn.addEventListener('touchend', (e) => { e.preventDefault(); handlers.onFireUp(); });
    this.fireBtn.addEventListener('touchcancel', () => handlers.onFireUp());
    container.appendChild(this.fireBtn);

    // Smaller weapon-switch button, up and to the left of FIRE — tap to cycle guns (F on a keyboard).
    this.weaponBtn = document.createElement('button');
    this.weaponBtn.textContent = '⇆';
    this.weaponBtn.setAttribute('aria-label', 'switch weapon');
    applyStyles(this.weaponBtn, {
      position: 'absolute',
      right: '148px',
      bottom: '78px',
      width: '70px',
      height: '70px',
      borderRadius: '50%',
      background: 'rgba(255,255,255,0.14)',
      border: '2px solid rgba(255,255,255,0.30)',
      color: '#fff',
      font: '700 30px/1 system-ui, sans-serif',
      touchAction: 'none',
      zIndex: '141',
    });
    this.weaponBtn.addEventListener('touchstart', (e) => { e.preventDefault(); handlers.onWeapon(); }, { passive: false });
    container.appendChild(this.weaponBtn);
  }

  // Top panel: current wave, live enemy/kill counts, and the equipped gun.
  setStatus(wave: number, enemies: number, kills: number, gunName: string) {
    this.panel.innerHTML =
      `WAVE ${wave}<br>enemies: ${enemies} &middot; kills: ${kills}` +
      `<br>🔫 ${gunName} &middot; ${TOUCH_ENABLED ? 'tap ⇆' : 'press F'}`;
  }

  // Health bar: fill width + colour (green → yellow → red) + numeric readout.
  setHealth(hp: number, max: number) {
    const frac = hp / max;
    this.hpFill.style.width = `${frac * 100}%`;
    this.hpFill.style.background = frac > 0.5 ? '#4be04b' : frac > 0.25 ? '#e0c93a' : '#e04b4b';
    this.hpText.textContent = `${hp} / ${max}`;
  }

  // Blink the hit ✕ when a shot connects with an enemy.
  flashHit() {
    this.hitMark.style.opacity = '1';
    setTimeout(() => { this.hitMark.style.opacity = '0'; }, 70);
  }

  // Blink the red vignette when the player is bitten.
  flashDamage() {
    this.vignette.style.opacity = '0.85';
    setTimeout(() => { this.vignette.style.opacity = '0'; }, 40);
  }

  showGameOver(title: string, wave: number, kills: number) {
    // Release the mouse so the overlay is clickable straight away (otherwise the pointer stays locked
    // from playing and you'd have to press Esc before "click to restart" works).
    if (document.pointerLockElement) document.exitPointerLock();
    this.overlay.style.display = 'flex';
    this.overlay.innerHTML =
      `<div style="font-size:34px;color:#ff5555">${title}</div>` +
      `<div>reached wave ${wave} &middot; ${kills} kills</div>` +
      `<div style="opacity:.8;font-weight:400">click to restart</div>`;
  }

  hideGameOver() {
    this.overlay.style.display = 'none';
  }

  dispose() {
    this.panel.remove();
    this.hpWrap.remove();
    this.vignette.remove();
    this.hitMark.remove();
    this.overlay.remove();
    this.fireBtn?.remove();
    this.weaponBtn?.remove();
  }
}
