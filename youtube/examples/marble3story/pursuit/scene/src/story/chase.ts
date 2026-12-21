// The chase: the world built once, then put at any frame. The flight, the fire, the dust and the
// lights are functions of time (authored); the rocks the hunter knocks off the rim and the stone
// bridge it brings down are Bullet's, handed over on their frame in a run forward.
import * as THREE from 'three';
import type { FPS } from 'marble3';
import * as bullet from 'marble3/bullet';
import { PhysicEntity } from 'marble3/entity';

import { Dust, Glows, Grains, Trail } from '../world/fx';
import type { Look } from '../world/look';
import { clamp, decay, hash3, rng, smooth } from '../world/math';
import { hunterVoxels, shipGroup, skiffVoxels } from '../world/ships';
import { gantry } from '../world/sign';
import { canyonAt, G, ledge, Rock, sandAt, sandMaterial, sandMesh } from '../world/terrain';
import { CYAN, PINK, type Voxel, chunked, voxelMaterial, voxelMesh } from '../world/voxels';
import { bar, floorAt, LOOP, LOOP_SECONDS, route, roofAt, S, sAt, SECONDS, T, widthAt } from './course';
import { type Bolt, bolts, charge, hunter, pose, skiff } from './flight';
import story from './story.json';

export const GRAVITY = 14;
const UP = new THREE.Vector3(0, 1, 0);
const v3 = (v: THREE.Vector3) => [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)];
const q4 = (q: THREE.Quaternion) => [+q.x.toFixed(5), +q.y.toFixed(5), +q.z.toFixed(5), +q.w.toFixed(5)];
const EMBER = new THREE.Color(1.0, 0.42, 0.14);
const SAND_DUST = new THREE.Color(0.8, 0.6, 0.42);
const ROCK_DUST = new THREE.Color(0.66, 0.42, 0.3);
const a = new THREE.Vector3();
const b = new THREE.Vector3();

/** A frame's place in the canyon: inside the cave, and how deep. */
const caveDepth = (p: THREE.Vector3) => {
  const c = canyonAt(p.x, p.z);
  if (!c || c.s < S.mouth - 2 || c.s > S.light + 2) return 0;
  if (p.y > floorAt(c.s) + roofAt(c.s)) return 0;
  return smooth(Math.min(c.s - S.mouth + 6, S.light + 6 - c.s) / 40);
};

type Loose = { at: number; blocks: { p: THREE.Vector3; size: number; colour: THREE.Color; v: THREE.Vector3 }[]; shown: THREE.InstancedMesh; done: boolean };

export class Chase {
  readonly seconds = SECONDS;
  readonly skiff = new THREE.Group();
  readonly hunter = new THREE.Group();
  private skiffPose = pose();
  private hunterPose = pose();
  private guns: THREE.InstancedMesh;
  private gunGlow: Float32Array;
  private shots: Bolt[];
  private sand: Grains;
  private chips: Grains;
  private dust: Dust;
  private glows = new Glows(96);
  private trails: Trail[] = [];
  private flashes = [new THREE.PointLight(0xffa060, 0, 90, 1.6), new THREE.PointLight(0xffa060, 0, 90, 1.6)];
  private headlight = new THREE.SpotLight(0xd8f4ff, 0, 90, 0.55, 0.65, 1.1);
  private engineLight = new THREE.PointLight(0x5fe6ff, 0, 14, 1.8);
  private loose: Loose[] = [];
  private bodies: PhysicEntity[] = [];
  private bodyCount = 0;
  private needle = new THREE.Vector3();
  private windowHole = new THREE.Vector3();
  private counts: Record<string, number> = {};
  private time = 0;

  constructor(private fps: FPS) {
    const { scene } = fps;
    const gravity = new bullet.btVector3(0, -GRAVITY, 0);
    fps.world.setGravity(gravity);
    bullet.destroy(gravity);

    // ---- Ground: fine sand along the course, coarse sand to the horizon.
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (let s = 0; s < sAt(bar(84)); s += 20) {
      route.at(s, a);
      x0 = Math.min(x0, a.x);
      x1 = Math.max(x1, a.x);
      z0 = Math.min(z0, a.z);
      z1 = Math.max(z1, a.z);
    }
    const fine = [x0 - 520, z0 - 620, x1 + 520, z1 + 620] as const;
    const material = sandMaterial();
    scene.add(sandMesh(...fine, 4, material));
    const inFine = (x: number, z: number) => x > fine[0] + 70 && x < fine[2] - 70 && z > fine[1] + 70 && z < fine[3] - 70;
    scene.add(sandMesh(-16000, -18000, 24000, 18000, 64, material, -1.2, inFine));

    // ---- Rock: walls, the cave's roof, the fin with the window, all on the 1.5 m grid.
    skiff(T.window, this.skiffPose);
    this.windowHole.copy(this.skiffPose.p);
    const rock = new Rock({ s: S.window, hole: new THREE.Vector2(0, this.windowHole.y), radius: 5.6 });
    const rockVoxels: Voxel[] = rock.blocks.map((k) => ({ x: k.x, y: k.y, z: k.z, size: k.size, color: new THREE.Color(k.r, k.g, k.b) }));
    const rockMaterial = voxelMaterial({ roughness: 0.88, metalness: 0, envMapIntensity: 0.6 }, 0.42);
    scene.add(chunked(rockVoxels, rockMaterial, 96, true));
    this.counts.rock_voxels = rockVoxels.length;

    // ---- Mixed sizes: boulders on the floor and the rim, crystals in the cave.
    const r = rng(1471);
    const boulders: Voxel[] = [];
    for (let s = S.canyonFull; s < S.canyon1 - 60; s += 9) {
      if (Math.abs(s - S.window) < 12 || (s > S.mouth - 10 && s < S.light + 10)) continue;
      const side = r() < 0.5 ? -1 : 1;
      const w = widthAt(s);
      const size = 2 + 2.2 * r();
      route.at(s, a);
      route.heading(s, b);
      const left = new THREE.Vector3(b.z, 0, -b.x);
      a.addScaledVector(left, side * (w / 2 - size * 0.4 - r() * 2.5));
      a.y = floorAt(s) + size * 0.35;
      const tone = 0.55 + 0.3 * r();
      boulders.push({ x: a.x, y: a.y, z: a.z, size, color: new THREE.Color(0.62 * tone, 0.34 * tone, 0.22 * tone) });
    }
    for (let s = S.canyonFull; s < S.canyon1; s += 13) {
      for (const side of [-1, 1]) {
        if (r() < 0.45) continue;
        const size = 2.6 + 1.6 * r();
        route.at(s, a);
        route.heading(s, b);
        const left = new THREE.Vector3(b.z, 0, -b.x);
        a.addScaledVector(left, side * (widthAt(s) / 2 + 3 + 6 * r()));
        a.y = 0.4 + size * 0.4;
        const tone = 0.8 + 0.25 * r();
        boulders.push({ x: a.x, y: a.y, z: a.z, size, color: new THREE.Color(0.8 * tone, 0.5 * tone, 0.32 * tone) });
      }
    }
    scene.add(chunked(boulders, rockMaterial, 160, true));
    const crystals: Voxel[] = [];
    for (let s = S.mouth + 14; s < S.light - 8; s += 5.5) {
      const side = r() < 0.5 ? -1 : 1;
      const w = widthAt(s);
      const fl = floorAt(s);
      const y0 = fl + 1.5 + r() * (roofAt(s) - 3);
      route.at(s, a);
      route.heading(s, b);
      const left = new THREE.Vector3(b.z, 0, -b.x);
      const face = w / 2 + ledge(s, y0, side, w) - 0.25;
      const n = 5 + Math.floor(r() * 9);
      const colour = r() < 0.2 ? PINK : CYAN;
      for (let k = 0; k < n; k++) {
        const size = 0.3 + 0.35 * r();
        const p = a.clone().addScaledVector(left, side * (face - r() * 1.1)).addScaledVector(b, (r() - 0.5) * 2).setY(y0 + (r() - 0.3) * 1.6);
        crystals.push({ x: p.x, y: p.y, z: p.z, size, color: colour.clone(), glow: 2.2 + 2 * r() });
      }
    }
    scene.add(voxelMesh(crystals, voxelMaterial({ roughness: 0.25, metalness: 0.1 }, 0.2), false));
    this.counts.boulders = boulders.length;
    this.counts.crystals = crystals.length;

    // ---- The brand's gantry across the canyon's mouth.
    route.at(S.sign, a);
    route.heading(S.sign, b);
    const sign = gantry(a.clone().setY(6), b.clone(), widthAt(S.sign) + 22, -2);
    scene.add(voxelMesh(sign.voxels, voxelMaterial({ roughness: 0.6, metalness: 0.4 }, 0.3), true));
    this.counts.sign_voxels = sign.voxels.length;

    // ---- What Bullet takes: the stone bridge at the needle, and the rim rocks the hunter shoots.
    this.shots = bolts(this.bridge(scene));
    for (const shot of this.shots.filter((x) => x.kind === 'rock' && x.hit > bar(42.5) && x.hit < bar(43.2))) this.rimRocks(shot, r, scene);
    this.colliders();

    // ---- The ships.
    const skiffMesh = shipGroup(skiffVoxels(), 0.3, 0.32, 0.55);
    this.skiff.add(skiffMesh);
    this.headlight.position.set(0, 0, 1.6);
    this.headlight.target.position.set(0, -0.6, 14);
    this.skiff.add(this.headlight, this.headlight.target, this.engineLight);
    this.engineLight.position.set(0, 0.1, -1.8);
    const hv = hunterVoxels();
    this.hunter.add(shipGroup(hv.hull, 0.45, 0.42, 0.65));
    this.guns = voxelMesh(hv.guns, voxelMaterial({ roughness: 0.4, metalness: 0.2 }, 0.1), false);
    this.gunGlow = (this.guns.geometry.getAttribute('aGlow') as THREE.InstancedBufferAttribute).array as Float32Array;
    this.hunter.add(this.guns);
    scene.add(this.skiff, this.hunter);
    this.counts.skiff_voxels = (skiffMesh.children[0] as THREE.InstancedMesh).count;
    this.counts.hunter_voxels = hv.hull.length + hv.guns.length;

    // ---- Effects, scheduled once.
    this.sand = new Grains(7000, voxelMaterial({ roughness: 0.95 }, 0.2), GRAVITY, [new THREE.Color(0.86, 0.6, 0.38), new THREE.Color(0.78, 0.52, 0.32), new THREE.Color(0.93, 0.72, 0.5)]);
    this.chips = new Grains(3500, voxelMaterial({ roughness: 0.9 }, 0.35), GRAVITY, [new THREE.Color(0.7, 0.36, 0.2), new THREE.Color(0.85, 0.52, 0.32), new THREE.Color(0.55, 0.28, 0.17)]);
    this.dust = new Dust(2200);
    scene.add(this.sand.mesh, this.chips.mesh, this.dust.mesh, this.glows.mesh, ...this.flashes);
    this.schedule();
    this.trails = [
      ...[1, -1].map(() => new Trail(14, 0.15, 0.06, CYAN.clone(), 0.5)),
      ...[0, 1, 2, 3].map(() => new Trail(16, 0.3, 0.55, EMBER.clone(), 0.3)),
    ];
    scene.add(...this.trails.map((t) => t.mesh));
  }

  /** The stone bridge across the canyon at the needle: 2 m blocks, shown whole until the bolt lands. */
  private bridge(scene: THREE.Scene) {
    const s = S.needle;
    const w = widthAt(s);
    const fl = floorAt(s);
    route.at(s, a);
    route.heading(s, b);
    const left = new THREE.Vector3(b.z, 0, -b.x);
    const half = w / 2 + 5;
    const blocks: Loose['blocks'] = [];
    const r = rng(72);
    for (let d = -half; d <= half + 0.01; d += 2) {
      const inner = fl + 15 + 8 * (Math.abs(d) / half) ** 2.4;
      const top = fl + 23.5 + 2 * r();
      for (let y = inner; y <= top; y += 2) {
        for (const along of [-2, 0, 2]) {
          const p = a.clone().addScaledVector(left, d).addScaledVector(b, along).setY(y + 1);
          const tone = 0.75 + 0.3 * r();
          blocks.push({ p, size: 2, colour: new THREE.Color(0.78 * tone, 0.45 * tone, 0.28 * tone), v: new THREE.Vector3() });
        }
      }
    }
    const centre = a.clone().setY(fl + 24);
    this.needle.copy(centre);
    for (const k of blocks) {
      // Thrown out from where the bolt lands, and down.
      const off = k.p.clone().sub(centre);
      k.v.copy(off).normalize().multiplyScalar(6 / (1 + off.length() * 0.08)).add(new THREE.Vector3(0, -2, 0)).addScaledVector(b, 1.5);
    }
    this.addLoose(T.collapse, blocks, scene);
    this.counts.bridge_blocks = blocks.length;
    return centre;
  }

  /** Boulders on the rim where a shot lands, knocked into the canyon when it does. */
  private rimRocks(shot: Bolt, r: () => number, scene: THREE.Scene) {
    const c = canyonAt(shot.aim.x, shot.aim.z);
    if (!c) return;
    route.at(c.s, a);
    route.heading(c.s, b);
    const left = new THREE.Vector3(b.z, 0, -b.x);
    const side = Math.sign(c.d) || 1;
    const blocks: Loose['blocks'] = [];
    for (let k = 0; k < 9; k++) {
      const size = 1.8 + 1.6 * r();
      const along = (r() - 0.5) * 16;
      const out = widthAt(c.s) / 2 + 1.5 + r() * 5;
      const p = a.clone().addScaledVector(b, along).addScaledVector(left, side * out).setY(0.6 + size / 2 + r() * 1.5);
      const tone = 0.75 + 0.3 * r();
      const v = left.clone().multiplyScalar(-side * (4 + 4 * r())).addScaledVector(UP, 2 + 3 * r()).addScaledVector(b, 2 * (r() - 0.5));
      blocks.push({ p, size, colour: new THREE.Color(0.8 * tone, 0.46 * tone, 0.28 * tone), v });
    }
    this.addLoose(shot.hit + 0.02, blocks, scene);
    this.counts.rim_rocks = (this.counts.rim_rocks ?? 0) + blocks.length;
  }

  private addLoose(at: number, blocks: Loose['blocks'], scene: THREE.Scene) {
    const shown = voxelMesh(
      blocks.map((k) => ({ x: k.p.x, y: k.p.y, z: k.p.z, size: k.size, color: k.colour })),
      voxelMaterial({ roughness: 0.88 }, 0.4),
      true,
    );
    scene.add(shown);
    this.loose.push({ at, blocks, shown, done: false });
  }

  /** Static floor and walls for the falling rock, only where rock falls. */
  private colliders() {
    const spans: [number, number][] = [
      [S.rockfall + 20, S.rockfall + 200],
      [S.needle - 50, S.needle + 70],
    ];
    for (const [s0, s1] of spans) {
      for (let s = s0; s < s1; s += 16) {
        const w = widthAt(s);
        const fl = floorAt(s);
        route.at(s, a);
        route.heading(s, b);
        const yaw = Math.atan2(b.x, b.z);
        const turn = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
        const left = new THREE.Vector3(b.z, 0, -b.x);
        const box = (centre: THREE.Vector3, hx: number, hy: number, hz: number) => {
          const e = new PhysicEntity({ mass: 0, shape: new bullet.btBoxShape(new bullet.btVector3(hx, hy, hz)), position: centre, quaternion: turn });
          e.three.visible = false;
          e.body.setFriction(0.9);
          e.body.setRestitution(0.15);
          this.fps.add(e);
        };
        box(a.clone().setY(fl - 2), w / 2 + 10, 2, 9);
        for (const side of [-1, 1]) box(a.clone().addScaledVector(left, side * (w / 2 + 3)).setY(fl + 25), 2, 25, 9);
      }
    }
  }

  /** Every effect that is a closed form of time, placed once: the skiff's wake, impacts, the dust. */
  private schedule() {
    const ps = pose();
    for (let f = 0; f < this.seconds * 60; f++) {
      const t = f / 60;
      skiff(t, ps);
      const ground = sandAt(ps.p.x, ps.p.z);
      const alt = ps.p.y - ground;
      const s = sAt(t);
      if (alt > 8 || (s > S.mouth && s < S.light) || (t > LOOP.start && t < LOOP.start + LOOP_SECONDS)) continue;
      const k = clamp(1 - (alt - 2.2) / 6);
      const at = ps.p.clone().addScaledVector(ps.f, -1.8).setY(ground + 0.1);
      const back = ps.f.clone().multiplyScalar(-0.6).add(UP);
      if (hash3(f, 1, 7) < k) this.sand.burst(t, at, 2, 9, back, 0.9, 0.14, ground, 1.3, 2.2);
      if (f % 3 === 0) this.dust.burst(t, at, 1, 4, back.clone().setY(0.25), 0.8, 0.9, 6 * k + 2, 1.7, 0.3 * k, SAND_DUST, 0.4);
    }
    for (const shot of this.shots) {
      const c = canyonAt(shot.aim.x, shot.aim.z);
      if (shot.kind === 'sand') {
        this.sand.burst(shot.hit, shot.aim, 130, 20, UP, 0.7, 0.32, shot.aim.y + 0.3, 3.0, 1.0);
        this.dust.burst(shot.hit, shot.aim, 16, 6, UP.clone().multiplyScalar(1.3), 1.2, 3, 13, 4.2, 0.55, SAND_DUST, 1.4);
      } else if (shot.kind === 'rock') {
        const floor = c ? floorAt(c.s) : shot.aim.y - 10;
        const dir = new THREE.Vector3(0, 0.5, 0);
        if (c) {
          route.at(c.s, a);
          dir.add(a.setY(shot.aim.y).sub(shot.aim).normalize());
        }
        this.chips.burst(shot.hit, shot.aim, 90, 16, dir.normalize(), 0.8, 0.38, floor, 3.2, 0.8);
        this.dust.burst(shot.hit, shot.aim, 12, 5, dir, 1.1, 2.4, 10, 3.6, 0.5, ROCK_DUST, 0.8);
      } else {
        this.chips.burst(shot.hit, shot.aim, 160, 14, UP, 1.0, 0.5, floorAt(S.needle), 4, 0.6);
        this.dust.burst(shot.hit, shot.aim, 40, 7, UP, 1.6, 6, 24, 8, 0.6, ROCK_DUST, 1.2);
        // The bridge reaching the floor: a wall of dust up the slot, between the hunter and the skiff.
        const fl = floorAt(S.needle);
        for (let k = 0; k < 6; k++) {
          route.at(S.needle - 12 + k * 6, a);
          this.dust.burst(shot.hit + 2.0 + 0.1 * k, a.clone().setY(fl + 2), 12, 9, UP.clone().multiplyScalar(1.6), 1.8, 5, 26, 9, 0.7, ROCK_DUST, 3);
        }
      }
    }
  }

  /** The scene at `frame`; `live` is a run forward, with Bullet stepped before each frame. */
  apply(frame: number, live: boolean) {
    const t = frame / 60;
    this.time = t;
    skiff(t, this.skiffPose);
    hunter(t, this.hunterPose);
    this.skiff.position.copy(this.skiffPose.p);
    this.skiff.quaternion.copy(this.skiffPose.q);
    this.hunter.position.copy(this.hunterPose.p);
    this.hunter.quaternion.copy(this.hunterPose.q);
    const heat = charge(t, this.shots);
    for (let i = 0; i < this.gunGlow.length; i++) this.gunGlow[i] = 0.4 + 4 * heat;
    this.guns.geometry.getAttribute('aGlow').needsUpdate = true;
    for (const set of this.loose) {
      const gone = t >= set.at;
      set.shown.visible = !gone;
      if (live && gone && !set.done) {
        set.done = true;
        set.blocks.forEach((k, i) => this.body(k, i));
      }
    }
    this.sand.update(t);
    this.chips.update(t);
    // Lights: the headlight in the cave, the flashes of the impacts.
    const cave = caveDepth(this.skiffPose.p);
    this.headlight.intensity = 140 * cave;
    this.engineLight.intensity = 1 + 3 * cave;
    let k = 0;
    for (const shot of this.shots) {
      const age = t - shot.hit;
      if (age < 0 || age > 0.5) continue;
      const light = this.flashes[k++ % 2];
      light.position.copy(shot.aim).addScaledVector(UP, 2);
      light.intensity = 700 * decay(age / 0.5, 5);
    }
    if (k === 0) for (const light of this.flashes) light.intensity = 0;
  }

  private body(k: Loose['blocks'][number], i: number) {
    const e = new PhysicEntity({
      mass: k.size ** 3,
      shape: new bullet.btBoxShape(new bullet.btVector3(k.size / 2, k.size / 2, k.size / 2)),
      geometry: new THREE.BoxGeometry(k.size, k.size, k.size),
      material: new THREE.MeshStandardMaterial({ color: k.colour, roughness: 0.88 }),
      position: k.p,
    });
    e.body.setFriction(0.8);
    e.body.setRestitution(0.2);
    const v = new bullet.btVector3(k.v.x, k.v.y, k.v.z);
    e.body.setLinearVelocity(v);
    v.setValue(hash3(i, 1, 2) * 2 - 1, hash3(i, 3, 4) * 2 - 1, hash3(i, 5, 6) * 2 - 1);
    e.body.setAngularVelocity(v);
    bullet.destroy(v);
    this.fps.add(e);
    this.bodies.push(e);
    this.bodyCount++;
  }

  /** What depends on the camera, just before a picture is drawn: facing sprites, glows, trails, cave darkness. */
  beforeRender(camera: THREE.PerspectiveCamera, look: Look) {
    const t = this.time;
    this.dust.update(t, camera);
    const inside = caveDepth(camera.position);
    look.fill.intensity = 0.8 * (1 - 0.9 * inside);
    this.fps.scene.environmentIntensity = 0.5 * (1 - 0.92 * inside);
    (this.fps.scene.fog as THREE.FogExp2).density = 0.00062 * (1 - inside);
    this.glows.begin(camera);
    const sp = this.skiffPose;
    const boost = smooth((t - T.boost + 0.3) / 0.8);
    // Far away the engines stay a spark of a few pixels rather than vanishing.
    const far = Math.max(1, camera.position.distanceTo(sp.p) / 60);
    const dim = 1 - 0.75 * inside;
    for (const side of [1, -1]) {
      a.set(side * 0.42, -0.02, -1.56).applyQuaternion(sp.q).add(sp.p);
      this.glows.add(a, (0.45 + 0.5 * boost) * far, CYAN, (0.7 + 0.8 * boost) * dim);
    }
    const hp = this.hunterPose;
    for (const x of [-4.6, -2, 2, 4.6]) {
      a.set(x, -0.2, -20.4).applyQuaternion(hp.q).add(hp.p);
      this.glows.add(a, 3.2, EMBER, 0.8);
    }
    const heat = charge(t, this.shots);
    for (const side of [1, -1]) {
      a.set(side * 4.6, -0.1, 21.2).applyQuaternion(hp.q).add(hp.p);
      this.glows.add(a, 2.5 + 3 * heat, EMBER, 0.3 + 2.2 * heat);
    }
    const muzzle = pose();
    for (const shot of this.shots) {
      if (t < shot.fire || t > shot.hit + 0.6) continue;
      if (t <= shot.hit) {
        hunter(shot.fire, muzzle);
        a.set(shot.gun * 4.6, -0.1, 21.4).applyQuaternion(muzzle.q).add(muzzle.p);
        const u = (t - shot.fire) / (shot.hit - shot.fire);
        b.copy(a).lerp(shot.aim, u);
        const dir = shot.aim.clone().sub(a).normalize();
        for (let k = 0; k < 4; k++) this.glows.add(b.clone().addScaledVector(dir, -k * 1.6), 2.6 - k * 0.45, EMBER, 3.2 - k * 0.6);
      }
      const age = t - shot.hit;
      if (age >= 0) this.glows.add(shot.aim, 4 + 14 * age, EMBER, 1.4 * decay(age / 0.6, 4));
    }
    this.glows.end();
    const nozzle = (side: number) => (tau: number, out: THREE.Vector3, up: THREE.Vector3) => {
      skiff(tau, muzzle);
      out.set(side * 0.42, -0.02, -1.6).applyQuaternion(muzzle.q).add(muzzle.p);
      up.copy(muzzle.u);
    };
    const engine = (x: number) => (tau: number, out: THREE.Vector3, up: THREE.Vector3) => {
      hunter(tau, muzzle);
      out.set(x, -0.2, -20.6).applyQuaternion(muzzle.q).add(muzzle.p);
      up.copy(muzzle.u);
    };
    this.trails[0].update(t, nozzle(1), 1 + boost);
    this.trails[1].update(t, nozzle(-1), 1 + boost);
    [-4.6, -2, 2, 4.6].forEach((x, i) => this.trails[2 + i].update(t, engine(x), 1));
  }

  probe(frame: number) {
    return {
      t: +(frame / 60).toFixed(4),
      skiff: v3(this.skiffPose.p),
      skiff_q: q4(this.skiffPose.q),
      hunter: v3(this.hunterPose.p),
      hunter_q: q4(this.hunterPose.q),
      bodies: this.bodyCount,
      debris: this.bodies.slice(0, 4).map((e) => v3(e.three.position)),
    };
  }

  layout() {
    const place = (s: number) => {
      route.at(s, a);
      route.heading(s, b);
      return { at: v3(a.clone().setY(floorAt(s))), heading: v3(b), width: +widthAt(s).toFixed(3), floor: +floorAt(s).toFixed(3) };
    };
    return {
      title: story.title,
      seconds: this.seconds,
      tempo: story.tempo,
      marks_s: Object.fromEntries(Object.entries(T).map(([k, v]) => [k, +v.toFixed(4)])),
      loop: { start: +LOOP.start.toFixed(4), seconds: +LOOP_SECONDS.toFixed(4), radius: LOOP.radius },
      places: {
        sign: place(S.sign),
        canyon: place(S.canyonFull),
        slot: place(S.slot),
        window: { ...place(S.window), hole: v3(this.windowHole) },
        loop: place(S.loop),
        mouth: place(S.mouth),
        light: place(S.light),
        needle: { ...place(S.needle), bridge: v3(this.needle) },
        out: place(S.canyon1),
      },
      shots: this.shots.map((s) => ({ fire: +s.fire.toFixed(4), hit: +s.hit.toFixed(4), aim: v3(s.aim), kind: s.kind })),
      counts: { ...this.counts, grid_m: G },
      authored: [
        'both ships flight paths and attitudes (functions of time along the route; banking from the turn and gravity)',
        'the hunter fire, impacts, sand, chips, dust, trails and glows (closed forms of time)',
        'the terrain, canyon, cave and gantry (generated once)',
      ],
      physics: ['rocks knocked off the canyon rim by two shots', 'the stone bridge at the needle, brought down by the last shot'],
    };
  }
}
