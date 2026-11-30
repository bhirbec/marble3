import * as THREE from 'three';

import { GraphicEntity } from 'wasmotion/entity';
import type { FPS } from 'wasmotion';
import { TOUCH_ENABLED, type Player } from 'wasmotion/player';
import { raycastFromCamera } from 'wasmotion/physics';
import { Enemy, ENEMY_KINDS, EnemyKind } from './enemy';
import { FlyingEnemy } from './flying-enemy';
import { Weapon } from './weapon';
import { ShotEffects } from './shot-effects';
import { CombatHud } from './hud';

const MAX_HP = 100;         // player health, refilled at the start of every wave
const BITE_COOLDOWN = 850;  // ms between an enemy's bites while it's in reach

/* Wave-based combat. Click/tap fires a hitscan (raycast from the crosshair) with the
   current gun's damage; F cycles the gun. Enemies chase the player, bite when in reach, and die after
   enough hits; clear a wave and a bigger, harder one spawns (and the player heals to full). Later waves
   add flyers, occasional big pink brutes, and a massive green boss on milestone waves. The player has a
   health bar and can die → game over → click to restart. A GraphicEntity so update() ticks each frame. */
export class QuickFpsCombat extends GraphicEntity {
  private weapon: Weapon;
  private enemies: Enemy[] = [];
  private wave = 0;
  private kills = 0;
  private hp = MAX_HP;
  private gameOver = false;
  private lastShot = 0;
  private hud: CombatHud;
  private shotFx: ShotEffects;
  private _muzzle = new THREE.Vector3();
  private firing = false; // left button held → auto-fire (gated by the gun's cooldown)

  constructor(
    private fps: FPS,
    private camera: THREE.PerspectiveCamera,
    private player: Player,
    container: HTMLElement,
  ) {
    super();
    this.weapon = new Weapon(this.camera); // owns the gun model + its muzzle flash
    this.shotFx = new ShotEffects(this.fps.scene); // tracers + impact sparks
    this.hud = new CombatHud(container, {
      onRestart: () => this.restart(),
      onFireDown: () => this.beginFire(),
      onFireUp: () => this.endFire(),
      onWeapon: () => this.cycleWeapon(),
    });

    // Desktop input: mouse to fire, F to switch. On touchscreens the on-screen HUD buttons drive both
    // instead (a tap would otherwise synthesize a mousedown and fire on every look-tap).
    if (!TOUCH_ENABLED) {
      document.addEventListener('mousedown', this.onDown);
      document.addEventListener('mouseup', this.onUp);
      document.addEventListener('keydown', this.onKey);
    }
    window.addEventListener('blur', this.stopFiring); // don't keep firing if focus is lost
    this.updateHealth();
    this.startWave();
  }

  // Fire on press, then keep firing while held (update() pulls the trigger each frame; the per-gun
  // cooldown sets the rate). A quick tap/click is one shot. Driven by the mouse (desktop) or the
  // on-screen FIRE button (touch).
  private beginFire() {
    if (this.gameOver) return;
    this.firing = true;
    this.shoot();
  }
  private endFire() { this.firing = false; }
  private cycleWeapon() {
    if (this.gameOver) return;
    this.weapon.next();
    this.updateHud();
  }

  // Desktop input adapters: left mouse button → fire; F → switch gun.
  private onDown = (e: MouseEvent) => { if (e.button === 0) this.beginFire(); };
  private onUp = (e: MouseEvent) => { if (e.button === 0) this.endFire(); };
  private stopFiring = () => { this.firing = false; };
  private onKey = (e: KeyboardEvent) => { if (e.code === 'KeyF') this.cycleWeapon(); };

  private shoot() {
    const gun = this.weapon.def;
    const now = performance.now();
    if (now - this.lastShot < gun.cooldownMs) return; // fire-rate limit
    this.lastShot = now;

    this.weapon.fire(); // muzzle flash

    // Hitscan from the crosshair (screen centre). Only rigid bodies are hit — the gun viewmodel has no
    // physics body, so it never blocks the shot.
    const { collision, end } = raycastFromCamera(this.camera, this.fps.world);
    const to = collision?.position ?? end;

    // Tracer from the muzzle to the hit point, coloured by the gun.
    const muzzle = this.camera.localToWorld(this._muzzle.set(0.22, -0.22, -0.6));
    this.shotFx.tracer(muzzle, to, gun.tracer);

    if (collision) {
      // Impact spark wherever the shot landed — enemy OR wall/floor.
      this.shotFx.impact(to, gun.tracer);
      const ent = collision.entityId ? this.fps.entities[collision.entityId] : undefined;
      if (ent instanceof Enemy) {
        ent.hit(gun.damage);
        this.hud.flashHit();
      }
    }
  }

  private spawnPos(flying: boolean): THREE.Vector3 {
    const p = this.player.position;
    const y = flying ? 5 : 3;
    for (let i = 0; i < 24; i++) {
      const x = (Math.random() - 0.5) * 90;
      const z = (Math.random() - 0.5) * 90;
      const px = Math.round(x / 20) * 20, pz = Math.round(z / 20) * 20; // nearest pillar-grid point
      if (Math.hypot(x - px, z - pz) < 6) continue;    // avoid pillars
      if (Math.hypot(x - p.x, z - p.z) < 18) continue; // not in the player's lap
      return new THREE.Vector3(x, y, z);
    }
    return new THREE.Vector3((Math.random() - 0.5) * 90, y, (Math.random() - 0.5) * 90);
  }

  /* What spawns on a wave. Gentle at the start (a few red walkers), then ramps: flyers from wave 3,
     occasional pink brutes (10× HP) from wave 4, and a massive green boss (50× HP) on wave 5 and every
     10th wave after. Enemy speed also creeps up with the wave (capped). */
  private composeWave(wave: number): { kinds: EnemyKind[]; speed: number } {
    const kinds: EnemyKind[] = [];
    const push = (k: EnemyKind, n: number) => { for (let i = 0; i < n; i++) kinds.push(k); };

    push(ENEMY_KINDS.red, Math.min(2 + wave, 16)); // wave 1 = 3, grows, capped at 16

    if (wave >= 3) push(ENEMY_KINDS.flyer, Math.floor((wave - 1) / 2)); // 3→1, 5→2, 7→3…

    if (wave >= 4) {
      // Pink shows up occasionally — more likely (and more of them) as waves go on.
      const chance = Math.min(0.75, 0.2 + (wave - 4) * 0.07);
      if (Math.random() < chance) push(ENEMY_KINDS.pink, 1 + Math.floor(wave / 12));
    }

    if (wave === 5 || (wave >= 10 && wave % 10 === 0)) push(ENEMY_KINDS.green, 1 + Math.floor(wave / 30));

    const speed = Math.min(1 + (wave - 1) * 0.03, 1.6); // early waves near base speed, up to 1.6×
    return { kinds, speed };
  }

  private startWave() {
    this.wave++;
    this.hp = MAX_HP; // heal to full each wave
    this.updateHealth();
    const { kinds, speed } = this.composeWave(this.wave);
    for (const kind of kinds) {
      const flying = kind.id === 'flyer';
      const e = flying ? new FlyingEnemy(this.player, kind, speed) : new Enemy(this.player, kind, speed);
      e.position = this.spawnPos(flying);
      this.fps.add(e);
      this.enemies.push(e);
    }
    this.updateHud();
  }

  // Enemies bite the player when in reach (gated per-enemy by BITE_COOLDOWN). Damage varies by kind.
  // Flyers (damage 0) don't bite — they drop a cage instead (handled in the Enemy; the trap ends the
  // game via `caught`, checked in update()).
  private enemyAttacks() {
    const now = performance.now();
    const p = this.player.position;
    for (const e of this.enemies) {
      if (e.dead || e.damage <= 0) continue;
      const ep = e.position;
      if (Math.hypot(ep.x - p.x, ep.z - p.z) > e.attackRange) continue;
      if (now < e.nextBite) continue;
      e.nextBite = now + BITE_COOLDOWN;
      this.damagePlayer(e.damage);
      if (this.gameOver) return;
    }
  }

  private damagePlayer(dmg: number) {
    this.hp = Math.max(0, this.hp - dmg);
    this.updateHealth();
    this.hud.flashDamage();
    if (this.hp <= 0) this.endGame();
  }

  private updateHealth() {
    this.hud.setHealth(this.hp, MAX_HP);
  }

  private updateHud() {
    this.hud.setStatus(this.wave, this.enemies.length, this.kills, this.weapon.def.name);
  }

  private clearEnemies() {
    for (const e of this.enemies) this.fps.remove(e);
    this.enemies = [];
  }

  private endGame(title = 'YOU DIED') {
    this.gameOver = true;
    this.firing = false;
    this.clearEnemies(); // freeze the threat
    this.hud.showGameOver(title, this.wave, this.kills);
  }

  private restart() {
    this.clearEnemies();
    this.hud.hideGameOver();
    this.wave = 0;
    this.kills = 0;
    this.gameOver = false;
    this.startWave(); // refills health
  }

  update(delta: number = 0, _engine?: FPS): void {
    this.weapon.update(delta); // gun-swap bob + muzzle-flash fade
    this.shotFx.update(delta); // fade tracers / impact sparks

    if (this.gameOver) return; // no firing / attacks / waves while dead (effects still fade above)

    if (this.firing) this.shoot(); // auto-fire while held (shoot() gates on the gun's cooldown)

    this.enemyAttacks();
    if (this.gameOver) return;

    // A flyer's dropped cage landed on the player → caged, game over.
    for (const e of this.enemies) {
      if (e.caught) { this.endGame('CAGED!'); return; }
    }

    // Reap enemies that died from a shot (removal happens here, not inside the enemy's own update).
    let changed = false;
    for (const e of this.enemies) {
      if (e.dead) { this.fps.remove(e); this.kills++; changed = true; }
    }
    if (changed) this.enemies = this.enemies.filter((e) => !e.dead);

    // Wave cleared → next (bigger) wave; else refresh the count if any died.
    if (this.enemies.length === 0) this.startWave();
    else if (changed) this.updateHud();
  }

  dispose(): void {
    if (this.disposed) return;
    document.removeEventListener('mousedown', this.onDown);
    document.removeEventListener('mouseup', this.onUp);
    window.removeEventListener('blur', this.stopFiring);
    document.removeEventListener('keydown', this.onKey);
    this.clearEnemies();
    this.weapon.dispose();
    this.shotFx.dispose();
    this.hud.dispose();
    super.dispose();
  }
}
