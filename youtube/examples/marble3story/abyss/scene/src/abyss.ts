// ABYSS, "The Marble Key": what happens, and when (story.json's marks, in bars of the score).
//
// Authored here, as functions of the scene's time: the submersible's flight, its lamp, the light
// that runs over the gate, the sign, the colossus's eyes, the silt, and the camera, which is a
// `CameraTimeline` of Marble3's camera moves played by a `CameraRig`.
// Bullet's, through Marble3: the marble's fall, its roll down the chute and into the socket, and
// every plate of crust the gate sheds.
import * as THREE from 'three';
import type { FPS } from 'marble3';
import * as bullet from 'marble3/bullet';
import { CameraRig, CameraTimeline, createPose, ease, frameSubject, orbit, pan, travel, type CameraMove } from 'marble3/camera';
import { PhysicEntity } from 'marble3/entity';
import { Sphere } from 'marble3/object';

import { Dust } from './world/dust';
import type { Lens, Look } from './world/look';
import { clamp, hash3, lerp, ramp, rng, smooth } from './world/math';
import { signCells } from './world/sign';
import { CYAN, cube, PINK, voxelAttributes, waterMaterial, waterUniforms } from './world/voxels';
import story from './story.json';

const BAR = (60 / story.tempo.bpm) * story.tempo.beats_per_bar;
type Mark = keyof typeof story.marks;
/** Every mark, in seconds of scene time. */
export const T = Object.fromEntries(Object.entries(story.marks).map(([k, bars]) => [k, story.tempo.offset_s + bars * BAR])) as Record<Mark, number>;

const GRAVITY = 3.4; // water carries most of a stone's weight
const B = 1.5; // the colossus's blocks
const TOP = 18; // the crown of its head, where the gate stands
const FACE_Z = -2; // the gate's front face
const GATE = { cols: 13, rows: 21, layers: 3 };
const MARBLE_R = 0.4;
const SIGN_CELL = 0.14;
const SIGN_TOP = 36.4;
/** The chute's bed: from its lip out over the drop to the sill of the socket. */
const CHUTE = [new THREE.Vector3(0, 28.3, 4.6), new THREE.Vector3(0, 26.03, -1.98)] as const;
const HOVER = new THREE.Vector3(0, 30.2, 5.15);
const SUB_SCALE = 1.6;
const NICHE = new THREE.Vector3(0, 26.5, -3.5);
const COLOSSUS = new THREE.Box3(new THREE.Vector3(-12, 0, -9), new THREE.Vector3(12, 39, 2));
const UP = new THREE.Vector3(0, 1, 0);
const SPIRE_X = 11; // the spire stands off the gate's axis: the last shot looks straight down it

const v3 = (v: THREE.Vector3) => [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)];
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);

type Plate = { at: THREE.Vector3; when: number; size: THREE.Vector3; tone: number; body?: PhysicEntity };

/** The lens for each shot: where it is sharp, how open, how much the lights bloom. */
const LENS: Record<string, Lens> = {
  descent: { focus: 10, aperture: 0, bloom: 0.5 },
  arch: { focus: 10, aperture: 0, bloom: 0.5 },
  tilt: { focus: 10, aperture: 0, bloom: 0.5 },
  offering: { focus: 6.6, aperture: 0.0008, bloom: 0.5 },
  roll: { focus: 5.2, aperture: 0.0006, bloom: 0.28 },
  wake: { focus: 10, aperture: 0, bloom: 0.5 },
  orbit: { focus: 10, aperture: 0, bloom: 0.45 },
  reveal: { focus: 10, aperture: 0, bloom: 0.5 },
};

export class Abyss {
  readonly seconds = T.end;
  readonly rig: CameraRig;
  readonly shots: CameraTimeline;
  /** The submersible's own path: where it is and what its lamp is on, on the same clock. */
  private flight: CameraTimeline;
  private uniforms = waterUniforms(PINK, 0.9, 0.3);
  private dim = waterUniforms(PINK, 0.25, 0.3);
  private sub = new THREE.Group();
  private props: THREE.Object3D[] = [];
  private lamp = new THREE.SpotLight(0xfff0d2, 0, 70, 0.36, 0.8, 1.4);
  private beam: THREE.Mesh;
  private held: THREE.Mesh;
  private marble?: Sphere;
  private marbleLight = new THREE.PointLight(PINK, 0, 9, 1.8);
  private socketLight = new THREE.PointLight(PINK, 0, 26, 1.7);
  private gate: THREE.InstancedMesh;
  private gateGlow: THREE.InstancedBufferAttribute;
  private lines: Array<{ index: number; delay: number }> = [];
  private sign: THREE.InstancedMesh;
  private signEmit: THREE.InstancedBufferAttribute;
  private signCells = signCells();
  private plates: Plate[] = [];
  private crust: THREE.InstancedMesh;
  private stone: THREE.Material[];
  private trail = new THREE.MeshBasicMaterial({ color: 0x000000 });
  private eyes: Array<{ panel: THREE.MeshBasicMaterial; light: THREE.PointLight; lids: THREE.Mesh[] }> = [];
  private snow: THREE.InstancedMesh;
  private snowAt: Float32Array;
  private shafts: THREE.ShaderMaterial;
  private silt: Dust;
  private bodies = 0;
  private flightPose = createPose();

  constructor(private fps: FPS, private look: Look, camera: THREE.PerspectiveCamera) {
    const gravity = new bullet.btVector3(0, -GRAVITY, 0);
    fps.world.setGravity(gravity);
    bullet.destroy(gravity);

    this.stone = [0x4a565a, 0x424d52, 0x535f62].map((color) => waterMaterial({ color, roughness: 0.92, metalness: 0.02 }, this.uniforms, false));
    this.seabed();
    this.colossus();
    [this.gate, this.gateGlow] = this.buildGate();
    [this.sign, this.signEmit] = this.buildSign();
    this.crust = this.buildCrust();
    this.chute();
    this.held = new THREE.Mesh(new THREE.SphereGeometry(MARBLE_R, 40, 20), this.marbleMaterial());
    [this.beam] = [this.submersible()];
    fps.scene.add(this.held, this.marbleLight, this.socketLight);
    this.socketLight.position.copy(NICHE).setZ(FACE_Z + 1.2);
    [this.snow, this.snowAt] = this.buildSnow();
    this.shafts = this.buildShafts();
    this.silt = new Dust(900, new THREE.MeshStandardMaterial({ color: 0x8d968f, roughness: 1 }), 0.55);
    fps.scene.add(this.silt.mesh);
    this.scheduleSilt();

    this.flight = this.buildFlight();
    this.shots = this.buildShots();
    this.rig = new CameraRig({ camera });
    this.rig.play(this.shots).pause();
    fps.add(this.rig);
  }

  // ---- The world

  private static(size: [number, number, number], at: [number, number, number], turn?: THREE.Quaternion, material?: THREE.Material) {
    const body = new PhysicEntity({
      mass: 0,
      shape: new bullet.btBoxShape(new bullet.btVector3(size[0] / 2, size[1] / 2, size[2] / 2)),
      geometry: material ? new THREE.BoxGeometry(...size) : undefined,
      material,
      position: new THREE.Vector3(...at),
      quaternion: turn,
    });
    body.body.setFriction(0.9);
    this.fps.add(body);
    return body;
  }

  /** Silt, in long dunes that climb the colossus's chin. */
  private seabed() {
    const geometry = new THREE.PlaneGeometry(320, 320, 160, 160).rotateX(-Math.PI / 2);
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, z] = [p.getX(i), p.getZ(i)];
      const dunes = 0.9 * Math.sin(x * 0.07 + 1.3) * Math.cos(z * 0.05) + 0.5 * Math.sin(x * 0.19 + z * 0.13) + 0.25 * Math.sin(z * 0.31 - x * 0.07);
      const drift = 3.2 * Math.exp(-((x * x) / 500 + ((z - 3) * (z - 3)) / 60));
      p.setY(i, dunes + drift - 0.6);
    }
    geometry.computeVertexNormals();
    const floor = new THREE.Mesh(geometry, waterMaterial({ color: 0x7d8780, roughness: 1 }, this.uniforms, false));
    floor.receiveShadow = true;
    this.fps.scene.add(floor);
    this.static([320, 2, 320], [0, -1.2, 0]);
  }

  /** The head the gate stands on, and the spire with the arch the submersible flies through: one instanced mesh of blocks. */
  private colossus() {
    const cells: Array<[number, number, number, number]> = []; // x, y, z, size
    const random = rng(41);
    for (let i = 0; i < 16; i++) {
      for (let j = 0; j < 12; j++) {
        const [x, y] = [-12 + (i + 0.5) * B, (j + 0.5) * B];
        const [ax, eye, mouth] = [Math.abs(x), j >= 6 && j <= 7 && Math.abs(x) > 3 && Math.abs(x) < 9, j === 1 && Math.abs(x) < 5.2];
        // How many blocks the face stands back at this cell: its sides and its crown are rounded off.
        const back = (ax > 9.5 ? 1 : 0) + (j >= 10 && ax > 7.5 ? 1 : 0) + (eye || mouth ? 1 : 0);
        for (let k = back; k < 6; k++) cells.push([x, y, -(k + 0.5) * B, B]);
        const brow = j === 9 && ax < 10.5;
        const nose = ax < 1.5 && j >= 3 && j <= 8;
        if (brow || nose) cells.push([x, y, 0.5 * B, B]);
      }
    }
    // The spire: a stack that narrows as it climbs, two pillars and a lintel on its top.
    for (let j = 0; j < 14; j++) {
      const half = j < 10 ? 3 + (random() < 0.4 ? 1 : 0) : 3;
      for (let i = -half; i < half; i++) {
        for (let k = 0; k < (j < 6 ? 6 : 5); k++) {
          if (j > 2 && random() < 0.06) continue;
          cells.push([SPIRE_X + (i + 0.5) * B, (j + 0.5) * B - 1, 27 + (k + 0.5) * B, B]);
        }
      }
    }
    for (let j = 0; j < 5; j++) for (const x of [-3.75, 3.75]) for (const z of [29.25, 30.75]) cells.push([SPIRE_X + x, 20 + (j + 0.5) * B, z, B]);
    for (let i = -3; i < 3; i++) for (const z of [29.25, 30.75]) cells.push([SPIRE_X + (i + 0.5) * B, 27.5 + 0.5 * B, z, B]);

    const mesh = new THREE.InstancedMesh(cube(0.05), waterMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.03 }, this.uniforms), cells.length);
    voxelAttributes(mesh, cells.length);
    const tint = new THREE.Color();
    cells.forEach(([x, y, z, size], n) => {
      mesh.setMatrixAt(n, m4.compose(a.set(x, y, z), q.identity(), b.setScalar(size)));
      const shade = 0.20 + 0.07 * hash3(Math.round(x * 7), Math.round(y * 7), Math.round(z * 7));
      mesh.setColorAt(n, tint.setRGB(shade * 0.92, shade * 1.02, shade * 1.06));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    this.fps.scene.add(mesh);

    // What the plates and the marble can land on: the crown, the brow, the face.
    this.static([24, 2, 9], [0, TOP - 1, -4.5]);
    this.static([21, B, B], [0, 14.25, 0.75]);
    this.static([24, 16, 1], [0, 8, -0.5]);

    for (const side of [-1, 1]) {
      const panel = new THREE.MeshBasicMaterial({ color: 0x000000 });
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), panel);
      glass.position.set(side * 6, 10.5, -B + 0.03);
      const lids = [1, -1].map((half) => {
        const lid = new THREE.Mesh(new THREE.BoxGeometry(6, 1.5, 0.5), this.stone[1]);
        lid.position.set(side * 6, 10.5 + half * 0.75, -0.55);
        lid.userData.half = half;
        lid.castShadow = true;
        return lid;
      });
      const light = new THREE.PointLight(CYAN, 0, 46, 1.6);
      light.position.set(side * 6, 10.5, 3.5);
      // Slats across the glass: an eye that is a grille, not a lamp.
      for (const y of [9.75, 10.5, 11.25]) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(6, 0.16, 0.3), this.stone[1]);
        slat.position.set(side * 6, y, -B + 0.3);
        this.fps.scene.add(slat);
      }
      this.fps.scene.add(glass, light, ...lids);
      this.eyes.push({ panel, light, lids });
    }
  }

  /** The gate: a slab of metre blocks with a socket cut in its face, and the lines that will light. */
  private buildGate(): [THREE.InstancedMesh, THREE.InstancedBufferAttribute] {
    const cells: Array<[number, number, number, boolean]> = []; // x, row, layer, front
    for (let c = 0; c < GATE.cols; c++) {
      for (let j = 0; j < GATE.rows; j++) {
        const x = c - 6;
        for (let k = 0; k < GATE.layers; k++) {
          const mouth = k === 0 && Math.abs(x) <= 1 && (j === 8 || j === 9);
          const niche = k === 1 && x === 0 && j === 8;
          if (!mouth && !niche) cells.push([x, j, k, k === 0]);
        }
      }
    }
    const mesh = new THREE.InstancedMesh(cube(0.05), waterMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0.15 }, this.dim), cells.length);
    const { glow } = voxelAttributes(mesh, cells.length);
    const tint = new THREE.Color();
    cells.forEach(([x, j, k, front], n) => {
      mesh.setMatrixAt(n, m4.compose(a.set(x, TOP + j + 0.5, FACE_Z - 0.5 - k), q.identity(), one));
      const shade = 0.12 + 0.04 * hash3(x, j, k);
      mesh.setColorAt(n, tint.setRGB(shade, shade * 1.06, shade * 1.12));
      if (!front) return;
      const ring = (Math.abs(x) === 2 && j >= 7 && j <= 10) || ((j === 7 || j === 10) && Math.abs(x) <= 2);
      const spine = x === 0 && (j < 7 || j === 11 || j === 12);
      const rib = (j === 4 || j === 12) && Math.abs(x) <= 6;
      const frame = Math.abs(x) === 6 || j === 0 || j === GATE.rows - 1;
      if (ring || spine || rib || frame) this.lines.push({ index: n, delay: 0.085 * (Math.abs(x) + Math.abs(j - 8.5)) });
    });
    mesh.castShadow = mesh.receiveShadow = true;
    this.fps.scene.add(mesh);

    // The slab, as Bullet sees it: solid but for the mouth and the niche behind it.
    const zc = FACE_Z - 1.5;
    this.static([5, 21, 3], [-4, TOP + 10.5, zc]);
    this.static([5, 21, 3], [4, TOP + 10.5, zc]);
    this.static([3, 8, 3], [0, TOP + 4, zc]);
    this.static([3, 11, 3], [0, TOP + 15.5, zc]);
    this.static([3, 2, 1], [0, TOP + 9, FACE_Z - 2.5]);
    this.static([1, 2, 1], [-1, TOP + 9, FACE_Z - 1.5]);
    this.static([1, 2, 1], [1, TOP + 9, FACE_Z - 1.5]);
    this.static([1, 1, 1], [0, TOP + 9.5, FACE_Z - 1.5]);
    return [mesh, glow];
  }

  /** The brand, set in the gate's face: dark until the gate wakes. */
  private buildSign(): [THREE.InstancedMesh, THREE.InstancedBufferAttribute] {
    const { cells, cols } = this.signCells;
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), waterMaterial({ color: 0x10161a, roughness: 0.6 }, this.dim), cells.length);
    const { emit } = voxelAttributes(mesh, cells.length);
    cells.forEach((cell, n) => {
      a.set((cell.col + 0.5 - cols / 2) * SIGN_CELL, SIGN_TOP - (cell.row + 0.5) * SIGN_CELL, FACE_Z + 0.02);
      mesh.setMatrixAt(n, m4.compose(a, q.identity(), b.set(SIGN_CELL * 0.92, SIGN_CELL * 0.92, 0.08)));
    });
    this.fps.scene.add(mesh);
    return [mesh, emit];
  }

  /** The crust over the sign: plates that are part of the picture until Bullet takes each one. */
  private buildCrust(): THREE.InstancedMesh {
    for (let x = -6; x <= 6; x++) {
      for (let j = 13; j <= 18; j++) {
        if (hash3(x, j, 5) < 0.07) continue;
        const depth = 0.3 + 0.25 * hash3(x, j, 9);
        const size = new THREE.Vector3(0.97, 0.97, depth);
        const when = T.wake + 0.35 + 0.16 * (18 - j) + 1.9 * hash3(x, j, 3);
        this.plates.push({ at: new THREE.Vector3(x, TOP + j + 0.5, FACE_Z + depth / 2 + 0.06), when, size, tone: 0.25 + 0.1 * hash3(x, j, 7) });
      }
    }
    const mesh = new THREE.InstancedMesh(cube(0.04), waterMaterial({ color: 0xffffff, roughness: 0.95 }, this.uniforms), this.plates.length);
    voxelAttributes(mesh, this.plates.length);
    const tint = new THREE.Color();
    this.plates.forEach((plate, n) => {
      mesh.setMatrixAt(n, m4.compose(plate.at, q.identity(), plate.size));
      mesh.setColorAt(n, tint.setRGB(plate.tone * 0.95, plate.tone * 1.03, plate.tone));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    this.fps.scene.add(mesh);
    return mesh;
  }

  /** A stone tongue from the socket out over the drop: a bed and two rails, as Bullet bodies. */
  private chute() {
    const [out, sill] = CHUTE;
    const along = sill.clone().sub(out);
    const length = along.length();
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), along.clone().normalize());
    const mid = out.clone().lerp(sill, 0.5);
    const place = (offset: THREE.Vector3): [number, number, number] => {
      const p = mid.clone().add(offset.applyQuaternion(turn));
      return [p.x, p.y, p.z];
    };
    const pale = waterMaterial({ color: 0x8f9a94, roughness: 0.9 }, this.uniforms, false);
    this.static([1.5, 0.3, length], place(new THREE.Vector3(0, -0.15, 0)), turn, pale);
    for (const side of [-1, 1]) this.static([0.22, 0.5, length], place(new THREE.Vector3(side * 0.62, 0.1, 0)), turn, pale);
    for (const side of [-1, 1]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, length), this.trail);
      line.position.set(...place(new THREE.Vector3(side * 0.47, 0.012, 0)));
      line.quaternion.copy(turn);
      this.fps.scene.add(line);
    }
  }

  private marbleMaterial() {
    return new THREE.MeshPhysicalMaterial({ color: 0xff4f95, emissive: PINK, emissiveIntensity: 0.5, roughness: 0.18, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.08 });
  }

  /** The submersible: a white hull, two thrusters, a lamp, and a claw for the marble. Its nose is +z. */
  private submersible(): THREE.Mesh {
    const hull = new THREE.MeshStandardMaterial({ color: 0xe6eaeb, emissive: 0x2a3438, roughness: 0.32, metalness: 0.1 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x14181b, roughness: 0.5, metalness: 0.4 });
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, at: [number, number, number], parent: THREE.Object3D = this.sub) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...at);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };
    add(new THREE.CapsuleGeometry(0.42, 0.95, 10, 28).rotateX(Math.PI / 2), hull, [0, 0, 0]);
    add(new THREE.TorusGeometry(0.4, 0.07, 12, 36), dark, [0, 0, 0.55]);
    add(new THREE.CircleGeometry(0.2, 28), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1d6).multiplyScalar(5) }), [0, 0, 0.905]);
    add(new THREE.BoxGeometry(0.06, 0.34, 0.5), hull, [0, 0.5, -0.45]);
    add(new THREE.SphereGeometry(0.075, 16, 10), new THREE.MeshBasicMaterial({ color: PINK.clone().multiplyScalar(3) }), [0, 0.44, 0.2]);
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.3, 0.07, 0.22), dark, [side * 0.52, 0, -0.25]);
      add(new THREE.CylinderGeometry(0.17, 0.2, 0.5, 20).rotateX(Math.PI / 2), hull, [side * 0.72, 0, -0.3]);
      const prop = add(new THREE.BoxGeometry(0.3, 0.05, 0.02), dark, [side * 0.72, 0, -0.58]);
      this.props.push(prop);
      add(new THREE.BoxGeometry(0.05, 0.5, 0.05).rotateX(-0.5), dark, [side * 0.17, -0.5, 0.42]);
    }
    this.lamp.position.set(0, 0, 0.9);
    this.lamp.target.position.set(0, 0, 10);
    this.sub.add(this.lamp, this.lamp.target);

    // The lamp's light in the water: a cone that thins away from the lens.
    const length = 22;
    const cone = new THREE.ConeGeometry(Math.tan(0.34) * length, length, 40, 1, true).rotateX(-Math.PI / 2).translate(0, 0, length / 2 + 0.9);
    const beam = new THREE.Mesh(
      cone,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { power: { value: 0 } },
        vertexShader: 'varying float vAlong; varying vec3 vN; varying vec3 vV; void main() { vAlong = (position.z - 0.9) / 22.0; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform float power; varying float vAlong; varying vec3 vN; varying vec3 vV; void main() { float rim = pow(abs(dot(vN, vV)), 1.6); float fall = pow(1.0 - clamp(vAlong, 0.0, 1.0), 2.2); gl_FragColor = vec4(vec3(1.0, 0.93, 0.78) * power * rim * fall, 1.0); }',
      }),
    );
    this.sub.add(beam);
    this.sub.scale.setScalar(SUB_SCALE);
    this.fps.scene.add(this.sub);
    return beam;
  }

  /** Marine snow: specks adrift in a box round the story, the same at any time asked for. */
  private buildSnow(): [THREE.InstancedMesh, Float32Array] {
    const count = 1500;
    const at = new Float32Array(count * 4);
    const random = rng(7);
    for (let i = 0; i < count; i++) at.set([random() * 70 - 35, random() * 60, random() * 90 - 25, random() * 6.28], i * 4);
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x8fc4cf }), count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fps.scene.add(mesh);
    return [mesh, at];
  }

  /** Shafts of surface light: tall sheets that shimmer, brightest where the story starts. */
  private buildShafts(): THREE.ShaderMaterial {
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float time; varying vec2 vUv;
        void main() {
          float bands = 0.5 + 0.5 * sin(vUv.x * 23.0 + sin(vUv.x * 7.0 + time * 0.25) * 2.0 + time * 0.12);
          float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
          float depth = smoothstep(0.0, 0.85, vUv.y);
          gl_FragColor = vec4(vec3(0.42, 0.78, 0.86) * 0.045 * pow(bands, 3.0) * edge * depth, 1.0);
        }`,
    });
    const random = rng(19);
    for (let i = 0; i < 9; i++) {
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(10 + random() * 10, 85), material);
      sheet.position.set(random() * 46 - 23, 44, random() * 62 - 6);
      sheet.rotation.set(0, random() * Math.PI, 0.16 + 0.1 * random());
      this.fps.scene.add(sheet);
    }
    return material;
  }

  /** Silt shaken loose: under the gate when it wakes, off the brow when the eyes open. */
  private scheduleSilt() {
    const random = rng(3);
    for (let i = 0; i < 14; i++) {
      this.silt.burst(T.wake + 0.1 + random() * 2.4, new THREE.Vector3(random() * 13 - 6.5, TOP + 0.1, FACE_Z + 0.4 + random()), 26, 0.9, 1.3, 0.09, TOP, 5.5);
    }
    for (let i = 0; i < 12; i++) {
      this.silt.burst(T.eyes - 0.1 + random() * 1.6, new THREE.Vector3(random() * 20 - 10, 13.4, 1.6), 22, 0.5, 0.2, 0.1, 1.5, 6);
    }
  }

  // ---- Who moves, and the camera

  private buildFlight(): CameraTimeline {
    const key = (p: [number, number, number], aim: [number, number, number]) => ({ position: p, target: aim });
    return new CameraTimeline([
      { end: T.arch, move: travel([key([17, 38, 50], [12, 27, 36]), key([12.5, 27, 37], [11, 24.5, 28])]) },
      { end: T.arrive, move: travel([key([12.5, 27, 37], [11, 24.5, 28]), key([10.6, 24.4, 29], [4, 25.5, 14]), key([0, 27, 13], [0, 21, -2])]) },
      { end: T.offer, move: travel([key([0, 27, 13], [0, 21, -2]), key([0.9, 28.8, 9.6], [0, 35, -2]), key(HOVER.toArray(), [0, 30.2, -2])], { easing: 'inOut' }) },
      { end: T.roll, move: travel([key(HOVER.toArray(), [0, 30.2, -2]), key(HOVER.toArray(), [0, 28.2, -2])]) },
      { end: T.wake, move: travel([key(HOVER.toArray(), [0, 28.2, -2]), key([0.7, 31.2, 7.6], [0, 27, -2])]) },
      { end: T.reveal, move: travel([key([0.7, 31.2, 7.6], [0, 27, -2]), key([7.5, 24.6, 6.5], [0, 31, -2]), key([8.5, 22.6, 12], [0, 30, -2])]) },
      { end: T.end, move: travel([key([8.5, 22.6, 12], [0, 30, -2]), key([2, 18.5, 18], [0, 19, -2]), key([-5.5, 14, 17], [-1.5, 10.5, 0])]) },
    ]);
  }

  private buildShots(): CameraTimeline {
    const subject = (time: number, out: THREE.Vector3) => out.copy(this.flight.at(time, this.flightPose).position);
    const gate: [number, number, number] = [0, 30, -3];
    const around = orbit({ center: gate, radius: [25, 29], azimuth: [Math.PI / 2 - 0.2, Math.PI / 2 + 0.72], height: [1.5, 6.5], fov: 44, lookOffset: [0, 1, 0] });
    const from = around(1, createPose());
    const fit = createPose();
    // The last shot starts where the orbit ended and backs away until the whole colossus is in the
    // picture, whatever the picture's shape.
    const reveal: CameraMove = (u, out) => {
      frameSubject(COLOSSUS, { direction: [-0.24, 0.02, 1], fov: 50, aspect: this.rig.camera.aspect, margin: 0.62 }, fit);
      const e = ease(u, 'out');
      out.position.lerpVectors(from.position, fit.position, e);
      out.target.lerpVectors(from.target, fit.target, e);
      out.fov = lerp(from.fov, fit.fov, e);
      return out;
    };
    const sweep = pan({ position: [1.8, 28.3, 21.5], from: [0, 23.5, -2], to: [0, 30.2, -2], fov: [46, 38] });
    const lamp = createPose();
    const tilt: CameraMove = (u, out) => {
      sweep(u, out);
      this.flight.at(lerp(T.arrive, T.offer, u), lamp);
      out.target.lerp(lamp.target, 0.6);
      return out;
    };
    return new CameraTimeline([
      // Riding down with the submersible: the move is an offset from it.
      { name: 'descent', end: T.arch, follow: subject, sway: 0.03, move: travel([{ position: [-5.6, 0.8, -5.0], target: [0, -0.5, -0.6], fov: 40 }, { position: [-5.9, 1.8, -1.4], target: [0, -0.5, -0.7], fov: 37 }, { position: [-5.6, 2.6, 0.9], target: [0, -0.5, -0.8], fov: 35 }]) },
      // Through the arch behind it, and the gate comes out of the dark.
      { name: 'arch', end: T.arrive, move: travel([{ position: [15.5, 29, 49], target: [11.5, 25, 34], fov: 46 }, { position: [12, 25.2, 38.5], target: [9, 24.8, 22], fov: 44 }, { position: [8.2, 26.4, 27.5], target: [0, 28, 0], fov: 40 }]) },
      // Over the submersible's shoulder, a tilt up the gate: a pan to where the lamp ends, the look
      // pulled to where the lamp is on the way.
      { name: 'tilt', end: T.offer, sway: 0.03, move: tilt },
      { name: 'offering', end: T.roll, sway: 0.015, move: travel([{ position: [5.2, 30.6, 8.6], target: [0, 29.6, 4.7], fov: 32 }, { position: [4.2, 29.6, 9.4], target: [0, 29.0, 4.2], fov: 32 }]) },
      // Beside the chute, the look held on the marble: Bullet moves it, the camera only keeps it in frame.
      { name: 'roll', end: T.wake, track: (_time, out) => this.marbleAt(out), move: travel([{ position: [4.6, 29.4, 4.2], target: [0, 0.1, -0.15], fov: 34 }, { position: [5.6, 28.6, 1.2], target: [0, 0.1, -0.2], fov: 34 }]) },
      { name: 'wake', end: T.orbit, sway: 0.04, move: travel([{ position: [2.6, 29.2, 7], target: [0, 27.4, -2], fov: 40 }, { position: [0.8, 30.2, 16], target: [0, 30.5, -2], fov: 43 }, { position: [-2.2, 31.5, 25], target: [0, 31, -2], fov: 46 }], { easing: 'out' }) },
      { name: 'orbit', end: T.reveal, move: around },
      { name: 'reveal', end: T.end, sway: 0.05, move: reveal },
    ]);
  }

  /** Where the marble is: in the claw until it is let go, then wherever Bullet has it. */
  private marbleAt(out: THREE.Vector3): THREE.Vector3 {
    if (this.marble) {
      this.marble.update();
      return out.copy(this.marble.three.position);
    }
    return out.copy(this.held.position);
  }

  // ---- A frame

  /** The things only a run forward can do: hand bodies to Bullet on their frame. */
  private simulate(frame: number, t: number) {
    if (frame === Math.round(T.release * 60)) {
      const marble = new Sphere({ radius: MARBLE_R, mass: 2, position: this.held.position.clone(), material: this.marbleMaterial(), castShadow: false, receiveShadow: false });
      (marble.three.children[0] as THREE.Mesh).geometry = new THREE.SphereGeometry(MARBLE_R, 40, 20);
      marble.body.setFriction(0.9);
      marble.body.setRollingFriction(0.02);
      marble.body.setRestitution(0.15);
      marble.body.setDamping(0.12, 0.1);
      this.fps.add(marble);
      this.marble = marble;
      this.held.visible = false;
      this.bodies++;
    }
    this.plates.forEach((plate, n) => {
      if (plate.body || t < plate.when) return;
      const [hx, hy, hz] = [hash3(n, 1, 2), hash3(n, 3, 4), hash3(n, 5, 6)];
      const body = new PhysicEntity({
        mass: 1.5,
        shape: new bullet.btBoxShape(new bullet.btVector3(plate.size.x / 2, plate.size.y / 2, plate.size.z / 2)),
        geometry: cube(0.04).scale(plate.size.x, plate.size.y, plate.size.z),
        material: this.stone[n % this.stone.length],
        position: plate.at.clone(),
      });
      body.body.setFriction(0.8);
      body.body.setRestitution(0.1);
      body.body.setDamping(0.25, 0.3);
      const v = new bullet.btVector3((hx - 0.5) * 1.4, 0.2 + hy * 0.5, 0.9 + hz * 1.6);
      body.body.setLinearVelocity(v);
      v.setValue((hy - 0.5) * 3, (hz - 0.5) * 2, (hx - 0.5) * 3);
      body.body.setAngularVelocity(v);
      bullet.destroy(v);
      this.fps.add(body);
      plate.body = body;
      this.bodies++;
    });
  }

  /** Puts the story at `frame`. `live` is a run forward, where Bullet may be handed bodies. */
  apply(frame: number, live: boolean) {
    const t = frame / 60;
    this.uniforms.uTime.value = this.dim.uTime.value = t;
    this.shafts.uniforms.time.value = t;

    // The submersible, its lamp on what it is flying at.
    const flight = this.flight.at(t, this.flightPose);
    const bob = 0.05 * Math.sin(t * 1.9) * smooth(ramp(T.arrive, T.arrive + 2, t));
    this.sub.position.copy(flight.position).setY(flight.position.y + bob);
    this.sub.lookAt(flight.target);
    for (const prop of this.props) prop.rotation.z = t * 31;
    const lit = 0.65 + 0.35 * smooth(ramp(0, 1.2, t));
    this.lamp.intensity = 190 * lit;
    // The lamp's cone thins while the camera is beside the chute: it crossed that shot as a white wedge.
    (this.beam.material as THREE.ShaderMaterial).uniforms.power.value = (0.2 - 0.13 * smooth(ramp(T.roll - 0.4, T.roll, t)) * (1 - smooth(ramp(T.wake, T.wake + 0.6, t)))) * lit;

    // The marble: in the claw, then Bullet's.
    this.sub.updateMatrixWorld(true);
    this.held.position.set(0, -0.72, 0.5).applyMatrix4(this.sub.matrixWorld);
    this.held.visible = !this.marble && (live || t < T.release);
    if (live) this.simulate(frame, t);
    this.marbleAt(this.marbleLight.position);
    const woke = smooth(ramp(T.wake - 0.05, T.wake + 0.5, t));
    this.trail.color.copy(PINK).multiplyScalar(1.5 * smooth(ramp(T.offer, T.release + 0.4, t)) * (1 + 0.6 * woke));
    this.marbleLight.intensity = 3.5 + 7 * woke;
    this.socketLight.intensity = 34 * woke * (0.85 + 0.15 * Math.sin(t * 5.1));

    // The gate's lines light outward from the socket.
    if (t > T.wake - 0.2 && t < T.wake + 5) {
      for (const line of this.lines) this.gateGlow.setX(line.index, smooth(ramp(0, 0.4, t - T.wake - line.delay)) * (0.86 + 0.14 * Math.sin(t * 3.3 + line.delay * 9)));
      this.gateGlow.needsUpdate = true;
    }
    // The sign lights across, left to right.
    if (t > T.sign - 0.2 && t < T.sign + 3) {
      const { cells, cols } = this.signCells;
      cells.forEach((cell, n) => {
        const on = smooth(ramp(0, 0.35, t - T.sign - (1.1 * cell.col) / cols)) * 1.9 * cell.tone;
        const tint = cell.line === 'tag' ? CYAN : PINK;
        this.signEmit.setXYZ(n, tint.r * on, tint.g * on, tint.b * on);
      });
      this.signEmit.needsUpdate = true;
    }
    // A plate leaves the picture's mesh on the frame Bullet takes it.
    this.plates.forEach((plate, n) => {
      const gone = plate.body !== undefined || (!live && t >= plate.when);
      this.crust.setMatrixAt(n, m4.compose(plate.at, q.identity(), gone ? b.setScalar(0) : plate.size));
    });
    this.crust.instanceMatrix.needsUpdate = true;

    // The colossus opens its eyes.
    const open = smooth(ramp(T.eyes, T.eyes + 1.3, t));
    for (const eye of this.eyes) {
      for (const lid of eye.lids) lid.position.y = 10.5 + lid.userData.half * (0.75 + 1.5 * open);
      const glow = open * (0.9 + 0.1 * Math.sin(t * 4.2));
      eye.panel.color.copy(CYAN).multiplyScalar(1.6 * glow);
      eye.light.intensity = 110 * glow;
    }

    // Snow and silt.
    for (let i = 0; i < this.snowAt.length / 4; i++) {
      const [x, y, z, phase] = [this.snowAt[i * 4], this.snowAt[i * 4 + 1], this.snowAt[i * 4 + 2], this.snowAt[i * 4 + 3]];
      a.set(x + 0.5 * Math.sin(t * 0.21 + phase), (((y - 0.11 * t) % 60) + 60) % 60, z + 0.4 * Math.cos(t * 0.17 + phase * 1.7));
      this.snow.setMatrixAt(i, m4.compose(a, q.identity(), b.setScalar(0.018 + 0.022 * ((phase * 7) % 1))));
    }
    this.snow.instanceMatrix.needsUpdate = true;
    this.silt.update(t);

    // The camera, and the lens its shot asks for.
    this.rig.seek(t);
    this.look.set(LENS[this.shots.shotAt(t).name], clamp((T.end - t) / 0.5), t);
  }

  /** One frame's facts for the log: the kit films a picture only if it logs what the dry run logged. */
  probe(frame: number) {
    const { camera } = this.rig;
    return {
      t: +(frame / 60).toFixed(4),
      shot: this.shots.shotAt(frame / 60).name,
      camera: [...v3(camera.position), +camera.fov.toFixed(3)],
      sub: v3(this.sub.position),
      marble: v3(this.marbleAt(a)),
      plates: this.plates.slice(0, 6).map((plate) => v3(plate.body ? plate.body.three.position : plate.at)),
      bodies: this.bodies,
    };
  }

  /** What does not move, and what the picture may claim. */
  layout() {
    return {
      series: story.series,
      title: story.title,
      seconds: this.seconds,
      tempo: story.tempo,
      score_from_bar: story.score_from_bar,
      marks_s: T,
      camera: {
        api: 'marble3/camera',
        through: 'CameraTimeline of travel, orbit, pan and frameSubject moves, sought by a CameraRig each frame',
        shots: this.shots.shots.map((s) => ({ name: s.name, start: s.start, end: s.end, follow: !!s.follow, track: !!s.track })),
      },
      counts: { gate_blocks: this.gate.count, sign_cells: this.sign.count, crust_plates: this.plates.length },
      authored: ["the submersible's flight and its lamp", 'the light running over the gate, and the sign', "the colossus's eyes", 'silt and marine snow', 'the camera (marble3/camera moves on a timeline)'],
      physics: ["the marble's fall, its roll down the chute and its rest in the socket (a Bullet sphere on static boxes)", 'the plates of crust the gate sheds'],
    };
  }
}
