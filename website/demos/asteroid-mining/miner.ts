import * as THREE from 'three';
import * as bullet from 'marble3/bullet';
import type { FPS } from 'marble3';
import { Collectible } from 'marble3/collectible';
import { GraphicEntity, PhysicEntity } from 'marble3/entity';
import { applyStyles } from 'marble3/style';
import type { Player } from 'marble3/player';

import type { Sounds } from './audio';
import { RobotFigure } from './figure';
import type { Cell, TerrainHit } from './quarry';
import { CENTRE, CYAN, GOLD, MUZZLE_AT, V, cube, voxelMaterial } from './seed';
import { Sparks } from './sparks';
import type { SeedWorld } from './world';

/* Playing the robot: the view from its head, the lance in its right hand, the beam that cuts the
   hills a bowl at a time, the blocks it throws loose (Bullet bodies), the crystals in the ore it
   uncovers, and collecting them by walking close. */

/** How far the lance reaches, in units: a little past the ring of hills from the landing floor. */
export const RANGE = 75;
/** Seconds of beam on one spot between two cuts. */
const CUT_EVERY = 0.16;
const CUT_RADIUS = 1.8;
const CUT_DEPTH = 2;
/** Loose blocks thrown per cut, and alive at once: the rest of a cut goes as grit. */
const THROWN_PER_CUT = 4;
const MAX_DEBRIS = 44;
const DEBRIS_LIFE = 9;
const MAX_CRYSTALS = 80;
/** Crystals closer than this drift to the robot. */
const MAGNET = 12;
/** The asteroid's walkable edge: past it the ground is the empty square round the disc. */
const EDGE = 78;
const BOB = 0.14;
const STRIDE = 6.5;

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const dir = new THREE.Vector3();
const right = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

type Debris = { body: PhysicEntity; born: number };
type Crystal = { body: Collectible; born: number; gold: boolean };

export type MinerOptions = {
  /** prefers-reduced-motion: no head bob (B turns it on) and no recoil shake. */
  reducedMotion: boolean;
  touch: boolean;
};

export class Miner extends GraphicEntity {
  crystals = 0;
  gold = 0;
  private time = 0;
  private firing = false;
  private beamOn = 0;
  private charge = 0;
  private untilCut = CUT_EVERY;
  private kick = 0;
  private bob: boolean;
  private phase = 0;
  private stride = 0;
  private bobAmount = 0;
  private hit: TerrainHit | null = null;
  private debris: Debris[] = [];
  private gems: Crystal[] = [];
  private shadowAt = new THREE.Vector3(Infinity, 0, 0);
  private ring = { at: -10, x: 0, z: 0, gold: false };
  private hand = new THREE.Group();
  private lance = new RobotFigure(['lance']);
  private beam = new THREE.Group();
  private beamCore: THREE.Mesh;
  private muzzle = new THREE.Vector3();
  private muzzleLight = new THREE.PointLight(CYAN, 0, 14, 1.8);
  private impactLight = new THREE.PointLight(CYAN, 0, 22, 1.6);
  private sparks: Sparks;
  private grit: Sparks;
  private rock: THREE.Material[];
  private block = cube(0.94, 0.055);
  private gem = new THREE.OctahedronGeometry(0.42).scale(1, 1.7, 1);
  private gemMaterials: Record<'cyan' | 'gold', THREE.MeshStandardMaterial>;
  private reticle = document.createElement('div');
  private fireButton?: HTMLButtonElement;
  private hintTimer?: ReturnType<typeof setTimeout>;
  private bannerTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private fps: FPS,
    private camera: THREE.PerspectiveCamera,
    private player: Player,
    private world: SeedWorld,
    private sounds: Sounds,
    private options: MinerOptions,
  ) {
    super();
    this.bob = !options.reducedMotion;
    const { scene } = fps;

    // The lance as the robot holds it, seen from its head: below and right of the eye, along the view.
    this.lance.mesh.rotation.x = Math.PI / 2;
    this.hand.add(this.lance.mesh);
    this.hand.position.set(2.15, -2.75, -0.2);
    this.hand.rotation.y = 0.06;
    this.hand.add(this.muzzleLight);
    this.muzzleLight.position.copy(MUZZLE_AT).multiplyScalar(V).applyEuler(this.lance.mesh.rotation);
    camera.add(this.hand);

    // The film's beam: a white-hot core in a cyan sheath.
    const rod = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true).rotateX(Math.PI / 2);
    this.beamCore = new THREE.Mesh(rod, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdffaff).multiplyScalar(9) }));
    const sheath = new THREE.Mesh(rod, new THREE.MeshBasicMaterial({ color: CYAN.clone().multiplyScalar(1.1), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    sheath.scale.set(3.2, 3.2, 1);
    this.beam.add(this.beamCore, sheath);
    this.beam.visible = false;
    scene.add(this.beam, this.impactLight);

    this.sparks = new Sparks(700, new THREE.MeshBasicMaterial({ color: CYAN.clone().lerp(new THREE.Color(0xffffff), 0.5).multiplyScalar(7) }), 9);
    // The film's linear rock greys: a hex colour here would read three times darker than the ground.
    this.rock = [0.4, 0.33, 0.47, 0.28].map((v) => voxelMaterial({ color: new THREE.Color().setRGB(v, v * 0.98, v * 0.97), roughness: 0.94, metalness: 0.02 }, world.quarry.uniforms));
    this.grit = new Sparks(500, this.rock[0], 4);
    this.grit.mesh.castShadow = true;
    scene.add(this.sparks.mesh, this.grit.mesh);
    const gem = (hue: THREE.Color, glow: number) => new THREE.MeshStandardMaterial({ color: hue.clone().multiplyScalar(0.35), emissive: hue, emissiveIntensity: glow, roughness: 0.15, metalness: 0.1 });
    this.gemMaterials = { cyan: gem(CYAN, 2.4), gold: gem(GOLD, 3.4) };

    this.buildHud();
    document.addEventListener('mousedown', this.onDown);
    document.addEventListener('mouseup', this.onUp);
    document.addEventListener('keydown', this.onKey);
    document.addEventListener('pointerlockchange', this.onLock);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('blur', this.stop);
  }

  /** Whether the player is in the game this frame: pointer locked on a desktop, not held behind a panel. */
  private get playing() {
    const input = this.player.inputController;
    return input.enabled && input.isLocked();
  }

  private onDown = (e: MouseEvent) => {
    if (e.button === 0 && this.playing && !this.options.touch) {
      this.sounds.start();
      this.firing = true;
    }
  };
  private onUp = (e: MouseEvent) => {
    if (e.button === 0) this.firing = false;
  };
  private stop = () => {
    this.firing = false;
    this.sounds.beam(false);
  };
  private onLock = () => {
    if (!document.pointerLockElement) this.stop();
  };
  private onVisibility = () => {
    if (document.visibilityState === 'hidden') this.sounds.suspend();
    else if (this.playing) this.sounds.start();
  };
  private onKey = (e: KeyboardEvent) => {
    if (!this.playing) return;
    if (e.code === 'KeyM') {
      this.sounds.setMuted(!this.sounds.muted);
      this.banner(this.sounds.muted ? 'Sound off · M to turn it on' : 'Sound on', 1400);
    } else if (e.code === 'KeyB') {
      this.bob = !this.bob;
      this.banner(this.bob ? 'Head bob on' : 'Head bob off · the view stays level', 1400);
    }
  };

  private buildHud() {
    const { hud } = this.fps;
    this.score();
    // On the canvas's own middle, not in the HUD's centre slot, where banners would push it about.
    applyStyles(this.reticle, { position: 'absolute', left: '50%', top: '50%', width: '22px', height: '22px', margin: '-11px 0 0 -11px', border: '2px solid rgba(255,255,255,0.55)', borderRadius: '50%', boxShadow: '0 0 0 1px rgba(0,0,0,0.35)', pointerEvents: 'none', zIndex: '120', transition: 'border-color 0.1s, transform 0.1s' });
    this.reticle.setAttribute('data-testid', 'mining-reticle');
    this.fps.renderer.domElement.parentElement?.appendChild(this.reticle);
    hud.hint(this.options.touch ? 'Hold FIRE to cut the hills · walk close to crystals to take them' : 'Hold the left button to fire the mining lance · walk close to crystals to take them · M sound · B head bob');
    this.hintTimer = setTimeout(() => hud.hint(''), 16000);
    if (this.options.touch) {
      const button = document.createElement('button');
      button.textContent = 'FIRE';
      button.setAttribute('aria-label', 'Fire the mining lance');
      button.setAttribute('data-testid', 'fire-btn');
      applyStyles(button, { position: 'fixed', right: '28px', bottom: '40px', width: '104px', height: '104px', borderRadius: '50%', background: 'rgba(61,224,255,0.18)', border: '2px solid rgba(61,224,255,0.6)', color: '#fff', font: '700 19px/1 system-ui, sans-serif', touchAction: 'none', zIndex: '141' });
      const down = (e: Event) => {
        e.preventDefault();
        this.sounds.start();
        this.firing = true;
      };
      const up = (e: Event) => {
        e.preventDefault();
        this.firing = false;
      };
      button.addEventListener('touchstart', down, { passive: false });
      button.addEventListener('touchend', up);
      button.addEventListener('touchcancel', up);
      document.body.appendChild(button);
      this.fireButton = button;
    }
  }

  private score() {
    const gold = this.gold ? ` · ${this.gold} gold` : '';
    this.fps.hud.text('crystals', `◆ ${this.crystals} crystal${this.crystals === 1 ? '' : 's'}${gold} · ${this.world.quarry.dug} blocks cut`, 'top-left');
  }

  private banner(text: string, ms: number) {
    this.fps.hud.banner(text);
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => this.fps.hud.banner(''), ms);
  }

  update(delta = 0) {
    const dt = Math.min(delta, 0.1);
    this.time += dt;
    const t = this.time;
    const { quarry, look, sky } = this.world;
    const { camera } = this;
    if (!this.playing && !this.options.touch) this.firing = false;

    // Aim from the eye, along the view: the reticle says whether the lance reaches.
    camera.getWorldDirection(dir);
    this.hit = quarry.raycast(camera.position, dir, RANGE);
    this.reticle.style.borderColor = this.hit ? 'rgba(61,224,255,0.95)' : 'rgba(255,255,255,0.45)';
    this.reticle.style.transform = this.firing && this.hit ? 'scale(0.8)' : '';

    this.beamOn = this.firing ? Math.min(1, this.beamOn + dt / 0.08) : Math.max(0, this.beamOn - dt / 0.12);
    this.sounds.beam(this.firing);
    if (this.firing && this.hit) {
      this.charge = Math.min(1, this.charge + dt / 0.35);
      quarry.heat(this.hit.point.x, this.hit.point.z, CUT_RADIUS, this.charge);
      this.untilCut -= dt;
      if (this.untilCut <= 0 && this.charge >= 1) {
        this.untilCut = CUT_EVERY;
        this.cut(this.hit);
      }
    } else {
      this.charge = Math.max(0, this.charge - dt * 2);
      this.untilCut = CUT_EVERY;
    }
    this.drawBeam(t);

    this.tend(t);
    this.ride(dt);
    this.keepOnAsteroid();

    // The scan ring the film swept over the ground, as a small echo of each cut.
    const u = (t - this.ring.at) / 0.7;
    const { uScan, uScanColor, uScanGain } = quarry.uniforms;
    uScan.value.set(this.ring.x, this.ring.z, 1 + 7 * Math.min(1, u), 0.45);
    uScanColor.value.copy(this.ring.gold ? GOLD : CYAN);
    uScanGain.value = u < 1 ? 1.2 * (1 - u) : 0;
    quarry.cool(dt);
    quarry.detail(camera.position);
    this.sparks.update(t);
    this.grit.update(t);
    sky.turn(t, devicePixelRatio);
    look.set({}, t);

    // The sun's shadow follows the robot in steps, so it does not swim while walking.
    const p = this.player.three.position;
    if (Math.hypot(p.x - this.shadowAt.x, p.z - this.shadowAt.z) > 12) {
      this.shadowAt.set(Math.round(p.x / 8) * 8, p.y, Math.round(p.z / 8) * 8);
      look.setShadow(this.shadowAt.x, quarry.ground(p.x, p.z), this.shadowAt.z, 56);
    }
  }

  private drawBeam(t: number) {
    const on = this.beamOn;
    this.lance.mesh.updateWorldMatrix(true, false);
    this.muzzle.copy(MUZZLE_AT).multiplyScalar(V).applyMatrix4(this.lance.mesh.matrixWorld);
    this.muzzleLight.intensity = 30 * on;
    this.beam.visible = on > 0;
    if (!on) {
      this.impactLight.intensity = 0;
      return;
    }
    const to = this.hit ? this.hit.point : b.copy(this.camera.position).addScaledVector(dir, RANGE);
    const flicker = 0.85 + 0.15 * Math.sin(t * 97) * Math.sin(t * 61);
    this.beam.position.copy(this.muzzle).lerp(to, 0.5);
    this.beam.lookAt(to);
    this.beam.scale.set(0.07 * on * flicker, 0.07 * on * flicker, this.muzzle.distanceTo(to));
    if (this.hit) this.impactLight.position.copy(this.hit.point).addScaledVector(this.hit.normal, 0.8);
    this.impactLight.intensity = this.hit ? 26 * on * flicker : 0;
  }

  /** One cut: the bowl dug, its blocks thrown or ground to grit, its ore turned to crystals. */
  private cut(hit: TerrainHit) {
    const t = this.time;
    const cells = this.world.quarry.dig(hit.point.x, hit.point.z, CUT_RADIUS, CUT_DEPTH);
    this.sparks.burst(t, hit.point, hit.normal, cells.length ? 14 : 6, 6, 0.06, 0.6);
    if (!cells.length) return; // the asteroid's bottom: sparks, nothing comes away
    this.sounds.crack(Math.min(1, cells.length / 14));
    this.grit.burst(t, hit.point, hit.normal, 8 + cells.length, 3.2, 0.13, 1.6);
    this.ring = { at: t, x: hit.point.x, z: hit.point.z, gold: false };
    if (!this.options.reducedMotion) this.kick = 1;

    let thrown = 0;
    for (const cell of cells) {
      if (cell.ore) this.free(cell);
      else if (thrown < THROWN_PER_CUT) this.throwBlock(cell, hit, thrown++);
    }
    // The cut's blast shoves whatever lies round it: blocks already thrown, crystals not yet taken.
    const push = new bullet.btVector3(0, 0, 0);
    for (const body of [...this.debris.map((d) => d.body), ...this.gems.map((g) => g.body)]) {
      a.subVectors(body.position, hit.point);
      const d = a.length();
      if (d > 4 || d < 1e-3) continue;
      a.normalize().multiplyScalar((4 - d) * 0.9).addScaledVector(UP, 1.2);
      push.setValue(a.x, a.y, a.z);
      body.body.activate(true);
      body.body.applyCentralImpulse(push);
    }
    bullet.destroy(push);
    this.score();
  }

  private throwBlock(cell: Cell, hit: TerrainHit, k: number) {
    const block = new PhysicEntity({
      mass: 1,
      shape: new bullet.btBoxShape(new bullet.btVector3(0.47, 0.47, 0.47)),
      geometry: this.block,
      material: this.rock[(cell.x + cell.y + cell.z) % this.rock.length],
      position: new THREE.Vector3(cell.x + 0.5, cell.y - 0.5, cell.z + 0.5),
    });
    // Only the ground right round a small rock is worth building in Bullet.
    Object.assign(block, { streamRadius: 2 });
    block.body.setFriction(0.85);
    block.body.setRestitution(0.25);
    // Off the face it was cut from, up, and a little back towards the robot, as in the film.
    a.copy(hit.normal).multiplyScalar(2.2 + 1.5 * Math.random()).addScaledVector(UP, 2.4 + 1.6 * Math.random());
    b.subVectors(this.player.three.position, hit.point).setY(0).normalize();
    a.addScaledVector(b, 1.2 + 0.8 * Math.random()).add(new THREE.Vector3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2));
    const v = new bullet.btVector3(a.x, a.y, a.z);
    block.body.setLinearVelocity(v);
    v.setValue((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6 + k);
    block.body.setAngularVelocity(v);
    bullet.destroy(v);
    this.fps.add(block);
    this.debris.push({ body: block, born: this.time });
    if (this.debris.length > MAX_DEBRIS) this.fps.remove(this.debris.shift()!.body);
  }

  /** A crystal from an ore cell: it springs out of the cut, then waits to be collected. */
  private free(cell: Cell) {
    const gold = cell.ore === 2;
    const crystal = new Collectible({
      item: gold ? 'gold crystal' : 'crystal',
      pickup: 'walk',
      radius: 0.42,
      // The robot's capsule is 2 units across its middle: within a few steps of its feet.
      reach: 3.4,
      geometry: this.gem,
      material: this.gemMaterials[gold ? 'gold' : 'cyan'],
      position: new THREE.Vector3(cell.x + 0.5, cell.y - 0.2, cell.z + 0.5),
      castShadow: false,
    });
    Object.assign(crystal, { streamRadius: 2 });
    const v = new bullet.btVector3((Math.random() - 0.5) * 3, 4 + 2 * Math.random(), (Math.random() - 0.5) * 3);
    crystal.body.setLinearVelocity(v);
    bullet.destroy(v);
    crystal.body.setRestitution(0.4);
    this.fps.add(crystal);
    const entry = { body: crystal, born: this.time, gold };
    crystal.enablePickup(this.fps, this.player, () => this.take(entry));
    this.gems.push(entry);
    if (this.gems.length > MAX_CRYSTALS) this.fps.remove(this.gems.shift()!.body);
    this.sounds.reveal(gold);
    if (gold) this.ring = { at: this.time, x: cell.x + 0.5, z: cell.z + 0.5, gold: true };
  }

  private take(crystal: Crystal) {
    this.gems.splice(this.gems.indexOf(crystal), 1);
    this.crystals++;
    if (crystal.gold) this.gold++;
    this.sounds.collect(crystal.gold);
    this.score();
    this.reticle.style.borderColor = crystal.gold ? '#ffe14d' : '#3de0ff';
    const milestone = this.crystals % 10 === 0 ? ` · ${this.crystals} in the hold` : '';
    this.banner(`${crystal.gold ? '+1 gold crystal' : '+1 crystal'}${milestone}`, 1100);
  }

  /** Ages the thrown blocks out, and draws nearby crystals in to the robot. */
  private tend(t: number) {
    while (this.debris.length && t - this.debris[0].born > DEBRIS_LIFE + 0.8) this.fps.remove(this.debris.shift()!.body);
    // What went over the rim is gone: under the disc lies only the map's bare floor, and past the
    // map nothing, to fall through forever.
    const lost = (body: PhysicEntity) => {
      const p = body.three.position;
      return p.y < -8 || (p.y < 2 && this.world.quarry.ground(p.x, p.z) < 0);
    };
    for (const list of [this.debris, this.gems] as { body: PhysicEntity }[][]) {
      for (let i = list.length - 1; i >= 0; i--) {
        if (!lost(list[i].body)) continue;
        this.fps.remove(list[i].body);
        list.splice(i, 1);
      }
    }
    for (const d of this.debris) {
      const fade = t - d.born - DEBRIS_LIFE;
      if (fade > 0) d.body.three.scale.setScalar(Math.max(0.01, 1 - fade / 0.8));
    }
    const me = this.player.three.position;
    const pull = new bullet.btVector3(0, 0, 0);
    for (const gem of this.gems) {
      if (t - gem.born < 0.9) continue;
      a.copy(gem.body.position);
      const d = Math.hypot(a.x - me.x, a.z - me.z);
      if (d > MAGNET) continue;
      b.set(me.x, me.y - 2, me.z).sub(a).normalize().multiplyScalar(6 + 10 * (1 - d / MAGNET));
      pull.setValue(b.x, b.y, b.z);
      gem.body.body.activate(true);
      gem.body.body.setLinearVelocity(pull);
    }
    bullet.destroy(pull);
  }

  /** The head's motion over the body's: a step's dip and sway while walking, the lance's recoil. */
  private ride(dt: number) {
    const v = this.player.body.getLinearVelocity();
    const speed = Math.hypot(v.x(), v.z());
    const walking = this.player.controller.grounded && speed > 0.6;
    this.bobAmount += ((walking && this.bob ? Math.min(1, speed / this.player.walkSpeed) : 0) - this.bobAmount) * Math.min(1, dt * 6);
    if (walking) {
      this.phase += (dt * speed * Math.PI) / STRIDE;
      const step = Math.floor(this.phase / Math.PI);
      if (step !== this.stride) {
        this.stride = step;
        this.sounds.step();
      }
    }
    const { camera } = this;
    right.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
    camera.position.y += (BOB * this.bobAmount * (Math.cos(2 * this.phase) - 1)) / 2;
    camera.position.addScaledVector(right, 0.6 * BOB * this.bobAmount * Math.sin(this.phase));
    this.kick = Math.max(0, this.kick - dt * 9);
    this.hand.position.z = -0.2 + 0.35 * this.kick;
    this.hand.position.y = -2.75 + (BOB * 0.5 * this.bobAmount * (Math.cos(2 * this.phase) - 1)) / 2;
    if (this.kick > 0) camera.position.addScaledVector(dir, -0.05 * this.kick);
    this.lance.update(this.time, 0.9 + 0.3 * this.beamOn);
  }

  /** The disc ends in a drop to nothing: the robot is turned back short of it. */
  private keepOnAsteroid() {
    const p = this.player.three.position;
    const d = Math.hypot(p.x - CENTRE, p.z - CENTRE);
    if (d <= EDGE) return;
    a.set(p.x - CENTRE, 0, p.z - CENTRE).multiplyScalar((EDGE - 0.3) / d);
    this.player.position = new THREE.Vector3(CENTRE + a.x, p.y, CENTRE + a.z);
    this.banner('The edge of the asteroid', 1200);
  }

  dispose() {
    if (this.disposed) return;
    document.removeEventListener('mousedown', this.onDown);
    document.removeEventListener('mouseup', this.onUp);
    document.removeEventListener('keydown', this.onKey);
    document.removeEventListener('pointerlockchange', this.onLock);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('blur', this.stop);
    clearTimeout(this.hintTimer);
    clearTimeout(this.bannerTimer);
    this.sounds.beam(false);
    for (const d of this.debris) this.fps.remove(d.body);
    for (const g of this.gems) this.fps.remove(g.body);
    this.fireButton?.remove();
    this.reticle.remove();
    this.fps.hud.text('crystals', '');
    this.fps.hud.hint('');
    this.fps.hud.banner('');
    this.camera.remove(this.hand);
    this.lance.dispose();
    this.fps.scene.remove(this.beam, this.impactLight, this.sparks.mesh, this.grit.mesh);
    this.sparks.dispose();
    this.grit.dispose();
    this.block.dispose();
    this.gem.dispose();
    for (const m of [...this.rock, ...Object.values(this.gemMaterials)]) m.dispose();
    this.world.quarry.uniforms.uScanGain.value = 0;
    super.dispose();
  }
}
