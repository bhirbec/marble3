// SEED, episode 1, "Landfall": what happens, and when (story.json's marks, in bars of the score).
//
// Authored here, as functions of the scene's time: the capsule's approach, its unfolding, the scan,
// the gathering and the assembly (world/swarm.ts), the robot's motion, the beam.
// Bullet's, through Marble3: the capsule's fall, bounces and roll on the voxel terrain, the pebbles it
// scatters, the blocks the vortex drops at `release`, and every block the beam cuts loose.
import * as THREE from 'three';
import type { FPS } from 'marble3';
import * as bullet from 'marble3/bullet';
import { PhysicEntity } from 'marble3/entity';
import { Sphere } from 'marble3/object';

import { Asteroid, CENTRE, WIDTH } from '../world/asteroid';
import { Capsule, Core, RADIUS, SHUT } from '../world/capsule';
import { Dust } from '../world/dust';
import type { Look } from '../world/look';
import { clamp, decay, easeInOut, easeOut, hash3, lerp, ramp, rng, smooth } from '../world/math';
import { CORE_AT, MUZZLE_AT, type Pose, REST, Robot, V } from '../world/robot';
import { type SignCell, signCells } from '../world/sign';
import type { Sky } from '../world/sky';
import { Swarm } from '../world/swarm';
import { CYAN, cube, GOLD, PINK, voxelMaterial } from '../world/voxels';
import story from './story.json';

const BEAT = 60 / story.tempo.bpm;
const BAR = BEAT * story.tempo.beats_per_bar;
type Mark = keyof typeof story.marks;
/** Every mark, in seconds of scene time. */
export const T = Object.fromEntries(Object.entries(story.marks).map(([k, bars]) => [k, story.tempo.offset_s + bars * BAR])) as Record<Mark, number>;

const GRAVITY = 3.2; // an asteroid's worth: slow arcs, long hang
const FACE = -1.42; // the way the robot will face, radians from +x towards +z: three-quarters into the sun
const HEADING = FACE + 2.0; // the way the capsule travels as it comes in
const SIGN_CELL = 0.12;
const SPARE = 230;
const PEBBLES = 30;

const v3 = (v: THREE.Vector3) => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
const flat = (a: number) => new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const qa = new THREE.Quaternion();
const mat = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

type Cut = { loose: number; at: number; x: number; y: number; z: number };

/** A soft point of light for the far-off capsule: a bright core in a fading halo. */
const flare = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.12, 'rgba(255,244,230,0.9)');
  grad.addColorStop(0.4, 'rgba(255,230,200,0.18)');
  grad.addColorStop(1, 'rgba(255,230,200,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
};

export class Landfall {
  readonly asteroid = new Asteroid();
  readonly robot = new Robot();
  readonly capsule = new Capsule();
  readonly core = new Core();
  readonly swarm: Swarm;
  readonly seconds = T.end;
  /** The ground at the centre, where everything happens. */
  ground = 0;
  /** Where the capsule came to rest: nominal until the landing has been simulated. */
  readonly site = new THREE.Vector3();
  readonly forward = flat(FACE);
  /** The robot's left, which is the right of whoever faces it: the way the sign reads. */
  readonly left = new THREE.Vector3();
  readonly mineAt = new THREE.Vector3();
  private sign = signCells();
  private signOrigin = new THREE.Vector3();
  private signPosts = 0;
  private dust: Dust;
  private sparks: Dust;
  private glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: flare(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, sizeAttenuation: false, transparent: true }));
  private beam = new THREE.Group();
  private beamCore: THREE.Mesh;
  private beamLight = new THREE.PointLight(CYAN, 0, 40, 1.6);
  private muzzleLight = new THREE.PointLight(CYAN, 0, 12, 1.8);
  private cuts: Cut[] = [];
  /** When the beam finishes each column of the cut, as `x,z`. */
  private opened = new Map<string, number>();
  private nextCut = 0;
  private afterGather: number[][] = [];
  private pebbles: PhysicEntity[] = [];
  private proxy?: Sphere;
  private restTurn = new THREE.Quaternion();
  private upright = new THREE.Quaternion();
  private contact = new THREE.Vector3();
  private dropAt = new THREE.Vector3();
  private velocity = new THREE.Vector3();
  private tumble = new THREE.Vector3(0.6, 0.3, -0.7).normalize();
  private kicked = false;
  private released = false;
  private settled = false;
  private rock: THREE.Material[];
  private target = new THREE.Vector3();
  private pose: Pose = { ...REST };
  private bodies = { landing: 1 + PEBBLES, release: 0, mined: 0 };

  constructor(private fps: FPS, private look: Look, private sky: Sky) {
    const gravity = new bullet.btVector3(0, -GRAVITY, 0);
    fps.world.setGravity(gravity);
    bullet.destroy(gravity);

    this.left.set(this.forward.z, 0, -this.forward.x);
    // Over the robot's shoulder as the closing shot sees it, the core a little left of the top.
    sky.arch(FACE + Math.PI + 0.54, 0.4, -0.3);
    this.asteroid.plan = () => this.planGround();
    this.asteroid.generate();
    fps.add(this.asteroid);
    this.afterGather = this.asteroid.heightMap.map((col) => [...col]);
    for (const l of this.asteroid.loose) if (l.use === 'gather') this.afterGather[l.x][l.z]--;
    // Linear greys, as the terrain's instances are painted: a hex colour here would read three times darker.
    this.rock = [0.4, 0.33, 0.47, 0.28].map((v) => voxelMaterial({ color: new THREE.Color().setRGB(v, v * 0.98, v * 0.97), roughness: 0.94, metalness: 0.02 }, this.asteroid.uniforms));

    // The approach: straight in, braking, to the point where Bullet takes the capsule.
    const fall = T.land - T.drop;
    this.contact.copy(this.site).addScaledVector(flat(HEADING), -1.7).setY(this.ground + RADIUS);
    this.velocity.copy(flat(HEADING)).multiplyScalar(1.15).setY(-1.5);
    this.dropAt.copy(this.contact).addScaledVector(this.velocity, -fall).add(a.set(0, 0.5 * GRAVITY * fall * fall, 0));
    this.upright.setFromAxisAngle(UP, Math.atan2(this.forward.x, this.forward.z));
    fps.scene.add(this.capsule.three, this.core.three);
    // Far off, the capsule is smaller than a pixel: what is seen of it is the sun on its shell, a point of light.
    this.glint.scale.setScalar(0.012);
    this.capsule.three.add(this.glint);

    // Loose stones on the landing floor, at rest until something hits them.
    const random = rng(12);
    for (let i = 0; i < PEBBLES; i++) {
      const size = 0.05 + 0.11 * random() ** 2;
      const [r, ang] = [0.45 + 3.2 * Math.sqrt(random()), random() * Math.PI * 2];
      const stone = new PhysicEntity({
        mass: size ** 3 * 9,
        shape: new bullet.btBoxShape(new bullet.btVector3(size / 2, size / 2, size / 2)),
        geometry: cube(size, 0.12),
        material: this.rock[i % this.rock.length],
        position: new THREE.Vector3(this.contact.x + Math.cos(ang) * r, this.ground + size / 2, this.contact.z + Math.sin(ang) * r),
        quaternion: new THREE.Quaternion().setFromAxisAngle(UP, random() * 3),
      });
      stone.body.setFriction(0.9);
      stone.body.setRestitution(0.25);
      fps.add(stone);
      this.pebbles.push(stone);
    }

    this.swarm = new Swarm(
      this.asteroid,
      this.robot,
      { cells: this.sign.cells, place: (cell, out) => this.placeSign(cell, out), scale: SIGN_CELL / V },
      { first: T.first, trickle: T.trickle, flood: T.flood, floodEnd: T.flood_end, build: T.build, built: T.built, sign: T.sign, signed: T.signed, release: T.release, beat: BEAT },
      this.site,
      this.seconds,
    );
    this.locate(this.site);
    fps.scene.add(this.swarm.bits);

    // Regolith thrown by each touch of the ground, and sparks where the beam cuts.
    this.dust = new Dust(520, this.rock[0], GRAVITY);
    this.dust.mesh.castShadow = true;
    const bounce = (2 * 0.42 * (1.5 + GRAVITY * fall)) / GRAVITY;
    this.dust.burst(T.land, a.copy(this.contact).setY(this.ground + 0.03), 340, 2.4, 2.6, 0.03, this.ground + 0.012, 9, flat(HEADING).multiplyScalar(0.25));
    this.dust.burst(T.land + bounce, a.copy(this.contact).addScaledVector(flat(HEADING), 1.15 * bounce).setY(this.ground + 0.03), 140, 1.2, 1.2, 0.025, this.ground + 0.012, 7);
    this.sparks = new Dust(900, new THREE.MeshBasicMaterial({ color: CYAN.clone().lerp(new THREE.Color(0xffffff), 0.5).multiplyScalar(7) }), GRAVITY);
    this.cuts.forEach((cut, k) => this.sparks.burst(cut.at, a.set(cut.x + 0.5, cut.y - 0.3, cut.z + 0.5), k % 2 ? 9 : 7, 3.4, 3.2, 0.07, cut.y - 6, 1.1, b.copy(this.forward).multiplyScalar(-0.5)));
    fps.scene.add(this.dust.mesh, this.sparks.mesh);

    // The beam: a white-hot core in a cyan sheath, from the lance's muzzle to the rock.
    const rod = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).rotateX(Math.PI / 2);
    this.beamCore = new THREE.Mesh(rod, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdffaff).multiplyScalar(9) }));
    const sheath = new THREE.Mesh(rod, new THREE.MeshBasicMaterial({ color: CYAN.clone().multiplyScalar(1.1), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    sheath.scale.set(3.2, 3.2, 1);
    this.beam.add(this.beamCore, sheath);
    this.beam.visible = false;
    fps.scene.add(this.beam, this.beamLight, this.muzzleLight);
  }

  /** With the heights known and nothing drawn yet: where the robot will mine, and how many blocks the story lifts. */
  private planGround() {
    const { asteroid } = this;
    const h = asteroid.heightMap;
    this.ground = h[CENTRE][CENTRE];
    this.site.set(CENTRE, this.ground, CENTRE);
    // The tallest crest ahead of where the robot will stand.
    let best = -1;
    for (let d = 20; d <= 31; d += 0.5) {
      for (let off = -0.2; off <= 0.2; off += 0.02) {
        const [x, z] = [Math.floor(CENTRE + Math.cos(FACE + off) * d), Math.floor(CENTRE + Math.sin(FACE + off) * d)];
        if (h[x][z] > best) {
          best = h[x][z];
          this.mineAt.set(x + 0.5, h[x][z], z + 0.5);
        }
      }
    }
    // The cut: an oval patch on the face of that hill, deepest in the middle.
    const across = this.left;
    for (let x = Math.floor(this.mineAt.x) - 8; x <= this.mineAt.x + 8; x++) {
      for (let z = Math.floor(this.mineAt.z) - 8; z <= this.mineAt.z + 8; z++) {
        if (x < 0 || z < 0 || x >= WIDTH || z >= WIDTH) continue;
        a.set(x + 0.5 - this.mineAt.x, 0, z + 0.5 - this.mineAt.z);
        const e = (a.dot(across) / 5.4) ** 2 + ((a.dot(this.forward) + 1.2) / 3.6) ** 2;
        if (e >= 1) continue;
        const layers = clamp(Math.round(1.1 + 3.2 * (1 - e)), 1, 4);
        if (h[x][z] - layers < this.ground + 2) continue;
        asteroid.mine.set(`${x},${z}`, layers);
        const deep = e < 0.07;
        if (deep || hash3(x, 5, z) < 0.62) asteroid.ore.set(`${x},${h[x][z] - layers},${z}`, deep ? 2 : 1);
      }
    }
    asteroid.gather = Math.ceil((this.robot.voxels.length + this.sign.cells.length) / 8) + SPARE;

    // The order the beam takes the patch: a layer at a time, sweeping across, back and forth.
    const blocks: (Cut & { layer: number; sweep: number })[] = [];
    for (const [key, layers] of asteroid.mine) {
      const [x, z] = key.split(',').map(Number);
      for (let l = 0; l < layers; l++) blocks.push({ loose: -1, at: 0, x, y: h[x][z] - l, z, layer: l, sweep: a.set(x + 0.5 - this.mineAt.x, 0, z + 0.5 - this.mineAt.z).dot(across) });
    }
    blocks.sort((u, v) => u.layer - v.layer || (u.layer % 2 ? v.sweep - u.sweep : u.sweep - v.sweep) || u.z - v.z);
    const span = T.answer - 0.8 - (T.fire + 0.6);
    blocks.forEach((cut, k) => (cut.at = T.fire + 0.6 + (span * k) / blocks.length));
    this.cuts = blocks;
    for (const cut of blocks) this.opened.set(`${cut.x},${cut.z}`, Math.max(cut.at, this.opened.get(`${cut.x},${cut.z}`) ?? 0));
  }

  /** Everything that hangs off where the capsule rests: the robot behind it, the vortex round the robot, the sign beside it. */
  private locate(site: THREE.Vector3) {
    this.site.copy(site).setY(this.ground);
    this.robot.base.copy(this.site).addScaledVector(this.forward, -2.1);
    this.signOrigin.copy(this.robot.base).addScaledVector(this.left, 4.4).addScaledVector(this.forward, 0.4);
    // The board clears the highest ground under it, and its posts go down from there.
    let top = this.ground;
    for (let k = 0; k <= this.sign.cols; k += 4) top = Math.max(top, this.asteroid.top(this.signOrigin.x + this.left.x * k * SIGN_CELL, this.signOrigin.z + this.left.z * k * SIGN_CELL));
    this.signOrigin.y = top + 1.45 + this.sign.rows * SIGN_CELL;
    this.signPosts = top;
    this.swarm.locate(this.robot.base);
    // Loose blocks carry their own index only once the asteroid has drawn them.
    if (this.cuts.length && this.cuts[0].loose < 0) {
      const index = new Map(this.asteroid.loose.map((l, i) => [`${l.x},${l.y},${l.z}`, i]));
      for (const cut of this.cuts) cut.loose = index.get(`${cut.x},${cut.y},${cut.z}`)!;
    }
  }

  /** Look development: puts the story where a dry run's landing left the capsule, without running it. */
  rest(x: number, z: number) {
    this.locate(a.set(x, this.ground, z));
  }

  private placeSign(cell: SignCell, out: THREE.Vector3) {
    out.copy(this.signOrigin).addScaledVector(this.left, (cell.col + 0.5) * SIGN_CELL);
    if (cell.back) out.addScaledVector(this.forward, -SIGN_CELL);
    out.y -= (cell.row + 0.5) * SIGN_CELL;
    if (cell.row >= this.sign.rows) out.y = Math.max(out.y, this.signPosts - 0.3); // a post stops in the ground
  }

  /** The capsule's place on its way in, before Bullet has it: a straight line, braking. */
  private approach(t: number, out: THREE.Vector3) {
    const back = T.drop - t;
    return out.copy(this.dropAt).addScaledVector(this.velocity, -back - 0.16 * back * back);
  }

  private body(size: number, at: THREE.Vector3, turn: THREE.Quaternion, velocity: THREE.Vector3, k: number) {
    const block = new PhysicEntity({
      mass: 1,
      shape: new bullet.btBoxShape(new bullet.btVector3(size / 2, size / 2, size / 2)),
      geometry: cube(size, 0.055),
      material: this.rock[k % this.rock.length],
      position: at,
      quaternion: turn,
    });
    block.body.setFriction(0.85);
    block.body.setRestitution(0.2);
    const v = new bullet.btVector3(velocity.x, velocity.y, velocity.z);
    block.body.setLinearVelocity(v);
    v.setValue(hash3(k, 1, 2) * 3 - 1.5, hash3(k, 3, 4) * 3 - 1.5, hash3(k, 5, 6) * 3 - 1.5);
    block.body.setAngularVelocity(v);
    bullet.destroy(v);
    this.fps.add(block);
  }

  /** The things only a run forward can do: hand bodies to Bullet on their frame. */
  private simulate(frame: number, t: number) {
    const at = (mark: number) => frame === Math.round(mark * 60);
    if (at(T.drop)) {
      this.proxy = new Sphere({ radius: RADIUS, mass: 3, position: this.dropAt.clone(), quaternion: qa.setFromAxisAngle(this.tumble, 0.9 * T.drop).clone(), castShadow: false, receiveShadow: false });
      (this.proxy.three.children[0] as THREE.Mesh).visible = false; // the capsule's own meshes are drawn in its place
      const body = this.proxy.body;
      body.setRestitution(0.42);
      body.setFriction(0.9);
      body.setRollingFriction(0.09);
      body.setDamping(0.02, 0.5);
      const v = new bullet.btVector3(this.velocity.x, this.velocity.y, this.velocity.z);
      body.setLinearVelocity(v);
      v.setValue(this.tumble.x * 0.9, this.tumble.y * 0.9, this.tumble.z * 0.9);
      body.setAngularVelocity(v);
      bullet.destroy(v);
      this.fps.add(this.proxy);
    }
    if (this.proxy && !this.kicked && this.proxy.position.y < this.ground + RADIUS + 0.04) {
      // The first touch throws the stones round it outward; where they go from there is Bullet's.
      this.kicked = true;
      const from = this.proxy.position;
      const push = new bullet.btVector3(0, 0, 0);
      for (const stone of this.pebbles) {
        a.subVectors(stone.position, from).setY(0);
        const d = a.length();
        if (d > 2.6) continue;
        const k = (stone.mass * 2.4) / (0.5 + d);
        a.normalize();
        push.setValue(a.x * k, k * 1.3, a.z * k);
        stone.body.activate(true);
        stone.body.applyCentralImpulse(push);
      }
      bullet.destroy(push);
    }
    if (at(T.settle) && this.proxy) {
      this.settled = true;
      this.restTurn.copy(this.proxy.three.quaternion);
      this.locate(this.proxy.position);
    }
    if (at(T.release)) {
      // The picture's ground is now the hills without what was gathered; Bullet's follows.
      this.released = true;
      for (let x = 0; x < WIDTH; x++) for (let z = 0; z < WIDTH; z++) this.asteroid.heightMap[x][z] = this.afterGather[x][z];
      this.asteroid.restream();
      this.swarm.spare.forEach((j, k) => {
        this.swarm.spareState(j, t, a, qa, b);
        this.body(1, a, qa, b, k);
      });
      this.bodies.release = this.swarm.spare.length;
    }
    while (this.nextCut < this.cuts.length && this.cuts[this.nextCut].at <= t) {
      const cut = this.cuts[this.nextCut++];
      this.asteroid.lower(cut.x, cut.z, 1);
      // Cut loose and shoved off the face of the hill, towards the robot.
      b.copy(this.forward).multiplyScalar(-1.6 - 1.4 * hash3(cut.x, cut.y, cut.z)).setY(1.2 + hash3(cut.z, cut.x, 2));
      this.body(0.94, a.set(cut.x + 0.5, cut.y - 0.5, cut.z + 0.5), qa.identity(), b, this.nextCut);
      this.bodies.mined++;
    }
  }

  /** The scene at `frame`. `live` is a run forward, one frame at a time, with the physics stepped before each. */
  apply(frame: number, live: boolean) {
    const t = frame / 60;
    if (live) this.simulate(frame, t);
    const beat = ((t - story.tempo.offset_s) / BEAT) % 1;
    const thump = decay(beat < 0 ? beat + 1 : beat, 3.5);

    // The capsule: on its way in, then wherever Bullet has it, then standing up on its legs.
    const legs = ramp(T.wake + BEAT, T.stand, t);
    const { three } = this.capsule;
    if (t < T.drop) {
      this.approach(t, three.position);
      three.quaternion.setFromAxisAngle(this.tumble, 0.9 * t);
    } else if (this.proxy && !this.settled) {
      three.position.copy(this.proxy.three.position);
      three.quaternion.copy(this.proxy.three.quaternion);
    } else if (!this.settled && t < T.settle) {
      // No physics has run (a sought frame): the arc Bullet would start, then a slide to the nominal rest.
      const fall = Math.min(t - T.drop, T.land - T.drop);
      three.position.copy(this.dropAt).addScaledVector(this.velocity, fall).add(a.set(0, -0.5 * GRAVITY * fall * fall, 0));
      three.position.lerp(a.copy(this.site).setY(this.ground + RADIUS), smooth(ramp(T.land, T.settle, t)));
      three.quaternion.setFromAxisAngle(this.tumble, 0.9 * t);
      this.restTurn.copy(three.quaternion);
    } else {
      three.position.copy(this.site).setY(this.ground + Capsule.stand(legs));
      three.quaternion.copy(this.restTurn).slerp(this.upright, easeInOut(ramp(T.wake, T.stand - 0.2, t)));
    }
    // The glint fades as the capsule comes near enough to be seen for itself.
    (this.glint.material as THREE.SpriteMaterial).color.setScalar(5 * (1 - smooth(ramp(T.glint + 3 * BAR, T.drop - 3 * BAR, t))) * ramp(T.glint - BAR, T.glint, t));
    this.glint.visible = t < T.drop;
    const awake = ramp(T.wake - 2 * BEAT, T.wake, t);
    this.capsule.set({
      ...SHUT,
      status: awake * (t < T.open_done ? 0.3 + 0.7 * thump : 1),
      legs,
      seams: ramp(T.seams, T.seams + BAR, t),
      petals: ramp(T.unfold + BAR, T.open_done, t),
      hatch: ramp(T.unfold, T.unfold + BAR, t),
      iris: ramp(T.iris, T.iris + BAR, t),
      rise: ramp(T.iris + 0.75 * BAR, T.core + BAR, t),
      deck: ramp(T.unfold + BAR, T.open_done, t),
    });

    // The robot: inert while it is built, then it wakes, looks itself over, and takes aim.
    const pose = this.poseAt(t);
    this.robot.pose(pose);
    this.swarm.pulse = thump * ramp(T.flood - BAR, T.flood, t) * (1 - ramp(T.built, T.built + BAR, t));
    const wake = ramp(T.power, T.power + BAR, t);
    this.swarm.power = 0.16 + 0.84 * wake * (wake < 1 ? 0.6 + 0.4 * Math.sin(t * 40) ** 2 : 1);
    this.swarm.update(t);

    // The core: in its cradle, then aloft over the capsule, then the robot's heart.
    const rise = ramp(T.iris + 0.75 * BAR, T.core + BAR, t);
    a.copy(three.position).add(b.set(0, Capsule.cradleAt(rise), 0).applyQuaternion(three.quaternion));
    b.copy(this.site).setY(this.ground + 2.6 + 0.12 * Math.sin(t * 1.3));
    a.lerp(b, easeInOut(ramp(T.scan + BAR, T.first + BAR, t)));
    this.robot.point('torso', CORE_AT, c);
    a.lerp(c, easeInOut(ramp(T.flood - 2 * BAR, T.build - BAR, t)));
    this.core.three.position.copy(a);
    const flash = decay((t - T.scan) / (2 * BAR), 3);
    const power = 0.5 * ramp(T.iris, T.core, t) + 0.5 * ramp(T.core, T.scan, t) + 0.7 * flash + 0.14 * thump * ramp(T.scan, T.first, t);
    const size = 1 + 0.6 * ramp(T.scan, T.first, t) + 1.9 * smooth(ramp(T.flood - 2 * BAR, T.build - BAR, t));
    this.core.set(t, power * (0.55 + 0.45 * (t < T.built ? 1 : 0.5 + 0.5 * wake)), size, ramp(T.core, T.scan, t) * (1 - 0.7 * ramp(T.flood, T.build, t)));

    // The scan: three rings out from the seed, then one back from the hill.
    const { uniforms } = this.asteroid;
    const ring = [T.scan, T.trickle - BAR, T.flood].filter((at) => t >= at).pop();
    uniforms.uScanGain.value = 0;
    if (t >= T.answer) {
      const u = clamp((t - T.answer - 2.5 * BAR) / (5 * BAR));
      uniforms.uScan.value.set(this.mineAt.x, this.mineAt.z, 2 + 72 * u ** 0.9, 0.6);
      uniforms.uScanColor.value.copy(GOLD);
      uniforms.uScanGain.value = t < T.answer + 2.5 * BAR ? 0 : 1.6 * (1 - smooth((u - 0.7) / 0.3));
    } else if (ring !== undefined) {
      const u = clamp((t - ring) / (3.5 * BAR));
      uniforms.uScan.value.set(this.site.x, this.site.z, 2 + 74 * u ** 0.85, 0.5);
      uniforms.uScanColor.value.copy(CYAN);
      uniforms.uScanGain.value = 0.95 * (1 - smooth((u - 0.6) / 0.4));
    }
    uniforms.uGlowColor.value.copy(t < T.fire - BAR ? PINK : CYAN);

    this.mining(t);
    this.dust.update(t);
    this.sparks.update(t);
    this.sky.turn(t, devicePixelRatio);
  }

  private poseAt(t: number): Pose {
    const p = this.pose;
    const up = easeInOut(ramp(T.power + 0.5 * BAR, T.power + 2.5 * BAR, t));
    const bell = (from: number, bars: number) => Math.sin(Math.PI * ramp(from, from + bars * BAR, t)) ** 1.5;
    const hand = bell(T.look, 2);
    const lance = bell(T.look + 1.75 * BAR, 2.25);
    const aim = easeInOut(ramp(T.aim, T.fire - 0.75 * BAR, t)) * (1 - 0.35 * easeInOut(ramp(T.answer, T.answer + BAR, t)));
    const firing = t >= T.fire && t < T.answer;
    const kick = firing ? decay((t - T.fire) / 0.7, 3) : 0;
    const hum = firing ? 0.006 * Math.sin(t * 71) : 0;
    p.yaw = Math.atan2(this.forward.x, this.forward.z);
    p.crouch = lerp(0.34, 0.05, up) + 0.13 * aim + 0.05 * kick;
    p.lean = lerp(0.17, 0, up) - 0.05 * kick + hum;
    p.waist = 0.34 * hand - 0.3 * lance;
    p.headPitch = lerp(0.52, 0, up) + 0.34 * hand + 0.22 * lance - 0.2 * easeInOut(ramp(T.answer + BEAT, T.answer + BAR, t));
    p.headYaw = 0.5 * hand - 0.62 * lance;
    p.armL = [0.05 + 1.0 * hand - 0.15 * aim, 0.1 + 0.2 * hand + 0.1 * aim, 0.2 + 1.25 * hand + 0.3 * aim];
    p.armR = [0.05 + 0.55 * lance, 0.1 + 0.28 * lance, 0.1 + 0.95 * lance];
    if (aim > 0) {
      // Point the lance down the line from its shoulder to the rock: pitch and roll from that line in the torso's frame.
      this.robot.pose(p);
      this.robot.point('armR', a.set(0, 0, 0), b);
      a.copy(this.target).sub(b).normalize().applyQuaternion(qa.copy(this.robot.partQuat[1]).invert());
      const roll = Math.asin(clamp(-a.x, -1, 1));
      const pitch = Math.atan2(a.z, -a.y);
      p.armR = [lerp(p.armR[0], pitch, aim) + 0.05 * kick, lerp(p.armR[1], roll, aim), lerp(p.armR[2], 0, aim)];
    }
    return p;
  }

  /** The beam, the blocks it has taken, the ore under them. */
  private mining(t: number) {
    const { mesh, glow, emit, veins } = this.asteroid;
    // The beam rests on the block it is about to take.
    const k = clamp(this.cuts.findIndex((cut) => cut.at > t), 0, this.cuts.length - 1);
    const next = this.cuts[t >= this.cuts[this.cuts.length - 1].at ? this.cuts.length - 1 : k];
    a.set(next.x + 0.5, next.y - 0.35, next.z + 0.5);
    if (t < T.fire) this.target.copy(this.mineAt).setY(this.mineAt.y - 0.5);
    else this.target.lerp(a, 0.2);
    for (const cut of this.cuts) {
      const gone = t >= cut.at;
      mesh.setMatrixAt(cut.loose, gone ? mat.makeScale(0, 0, 0) : mat.makeTranslation(cut.x + 0.5, cut.y - 0.5, cut.z + 0.5));
      glow.setX(cut.loose, gone ? 0 : 1.4 * ramp(cut.at - 0.4, cut.at, t));
    }
    const on = t >= T.fire && t < T.answer ? Math.min(1, (t - T.fire) / 0.12) : 0;
    this.beam.visible = on > 0;
    const charge = ramp(T.fire - 1.5 * BAR, T.fire, t) * (t < T.answer ? 1 : decay((t - T.answer) / 1.5, 3));
    this.robot.point('lance', MUZZLE_AT, b);
    this.muzzleLight.position.copy(b);
    this.muzzleLight.intensity = 14 * charge + 30 * on;
    if (on > 0) {
      const flicker = 0.85 + 0.15 * Math.sin(t * 97) * Math.sin(t * 61);
      this.beam.position.copy(b).lerp(this.target, 0.5);
      this.beam.lookAt(this.target);
      this.beam.scale.set(0.085 * on * flicker, 0.085 * on * flicker, b.distanceTo(this.target));
      this.beamLight.position.copy(this.target).addScaledVector(this.forward, -0.8).setY(this.target.y + 0.8);
      this.beamLight.intensity = 16 * on * flicker;
    } else this.beamLight.intensity = 0;
    // Ore lights as the cut reaches it. The deep ore stays dark until the cut has stood open, then it answers.
    const answer = t - T.answer;
    for (const vein of veins) {
      const open = this.opened.get(`${vein.x},${vein.z}`) ?? Infinity;
      const hue = vein.kind === 2 ? GOLD : CYAN;
      let lit = (0.6 + 1.3 * hash3(vein.x, vein.y, vein.z)) * smooth((t - open) / 0.8);
      if (vein.kind === 2) lit = answer < 0 ? 0 : 5 * (0.55 + 0.45 * Math.sin(answer * 5.2) ** 2) * Math.min(1, answer / 0.3);
      emit.setXYZ(vein.index, hue.r * lit, hue.g * lit, hue.b * lit);
    }
    emit.needsUpdate = true;
  }

  /** One frame's facts for the director: where everything is. */
  probe(frame: number) {
    this.robot.point('head', a.set(0, 5, 0), b);
    this.robot.point('lance', MUZZLE_AT, c);
    return {
      t: +(frame / 60).toFixed(4),
      capsule: v3(this.capsule.three.position),
      core: v3(this.core.three.position),
      site: v3(this.site),
      head: v3(b),
      muzzle: v3(c),
      target: v3(this.target),
      sign: v3(a.copy(this.signOrigin).addScaledVector(this.left, (this.sign.cols * SIGN_CELL) / 2).setY(this.signOrigin.y - (this.sign.rows * SIGN_CELL) / 2)),
      bodies: this.bodies.landing + this.bodies.release + this.bodies.mined,
      stones: this.pebbles.slice(0, 6).map((s) => v3(s.three.position)),
    };
  }

  /** What does not move, and what the picture may claim. */
  layout() {
    return {
      title: story.title,
      seconds: this.seconds,
      tempo: story.tempo,
      marks_s: T,
      ground: this.ground,
      forward: v3(this.forward),
      left: v3(this.left),
      contact: v3(this.contact),
      mine: v3(this.mineAt),
      hero_block: v3(this.swarm.hero(a)),
      sign: { cols: this.sign.cols, rows: this.sign.rows, cell: SIGN_CELL },
      counts: { terrain_blocks: this.asteroid.mesh.count, gathered: this.swarm.blocks.length, robot_voxels: this.robot.voxels.length, sign_voxels: this.sign.cells.length, mined: this.cuts.length, spare: this.swarm.spare.length, pebbles: PEBBLES },
      assembly_done_s: +this.swarm.done.toFixed(2),
      authored: ['capsule approach, self-righting and unfolding', 'scan rings', 'blocks lifting, the vortex, the assembly of the robot and the sign', 'robot motion', 'beam, dust and sparks'],
      physics: ['capsule fall, bounces and roll (a Bullet sphere on VoxelTerrain)', 'pebbles thrown by the landing', 'blocks the vortex drops at release', 'blocks cut loose by the beam'],
    };
  }
}
