import * as THREE from 'three';

import { GraphicEntity } from './entity/graphic';
import type { BaseGame } from './index';

// Camera moves as functions of time. A move (`travel`, `orbit`, `pan`) gives the camera's pose at any
// point of its length; a `CameraTimeline` strings moves into shots on one clock; a `CameraRig` puts
// a camera where the timeline says. Nothing here keeps state between two moments, so a time can be
// asked for in any order: a game plays a timeline forward, a capture seeks it frame by frame.

/** A point given as a `Vector3` or as `[x, y, z]`. */
export type Point = THREE.Vector3 | readonly [number, number, number];

/** Where a camera is, what it looks at, and its vertical field of view in degrees. */
export interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

/**
 * A camera move: the pose at `u`, from 0 at its start to 1 at its end, written into `out` and
 * returned. The same `u` always gives the same pose.
 */
export type CameraMove = (u: number, out: CameraPose) => CameraPose;

/** How a move's progress runs over its time, by name or as a function of 0..1 returning 0..1. */
export type Easing = 'linear' | 'in' | 'out' | 'inOut' | 'glide' | ((u: number) => number);

/** A moving thing a shot follows: an object in the scene, or its position as a function of time. */
export type Subject = THREE.Object3D | ((time: number, out: THREE.Vector3) => THREE.Vector3);

const DEFAULT_FOV = 50;
const clamp01 = (u: number) => Math.min(1, Math.max(0, u));
const smooth = (u: number) => u * u * (3 - 2 * u);
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const pair = (v: number | readonly [number, number]): readonly [number, number] =>
  typeof v === 'number' ? [v, v] : v;
const toVector = (p: Point, out = new THREE.Vector3()) =>
  p instanceof THREE.Vector3 ? out.copy(p) : out.set(p[0], p[1], p[2]);

/** A pose to pass as `out`, at the origin looking down −z. */
export const createPose = (): CameraPose => ({
  position: new THREE.Vector3(),
  target: new THREE.Vector3(0, 0, -1),
  fov: DEFAULT_FOV,
});

/**
 * Progress eased: `u` clamped to 0..1 and bent by `easing`. `glide`, the default, eases in and out
 * but is never at rest, so two moves cut together do not stop dead at the cut; `inOut` does stop.
 */
export function ease(u: number, easing: Easing = 'glide'): number {
  u = clamp01(u);
  if (typeof easing === 'function') return easing(u);
  switch (easing) {
    case 'linear': return u;
    case 'in': return u * u;
    case 'out': return 1 - (1 - u) * (1 - u);
    case 'inOut': return smooth(u);
    default: return 0.55 * u + 0.45 * smooth(u);
  }
}

/** One key of a `travel`: where the camera is and what it looks at as it passes. */
export interface CameraKey {
  position: Point;
  target: Point;
  /** Field of view at this key; the move's `fov` when left out. */
  fov?: number;
}

export interface TravelOptions {
  easing?: Easing;
  /** Field of view of the keys that give none. Default 50. */
  fov?: number;
}

// Catmull-Rom through evenly spaced values: it passes through every key.
function spline(a: number, b: number, c: number, d: number, t: number): number {
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
}

/**
 * A move through `keys`, evenly spaced over its length: a dolly, a crane, a fly-through. Two keys
 * are a straight line; more are joined by a curve that passes through each, so the camera rounds a
 * corner instead of turning on it. One key is a held shot. `easing` bends the whole move, not each leg.
 */
export function travel(keys: readonly CameraKey[], options: TravelOptions = {}): CameraMove {
  if (keys.length === 0) throw new Error('travel() needs at least one key');
  const fallback = options.fov ?? DEFAULT_FOV;
  const positions = keys.map((k) => toVector(k.position));
  const targets = keys.map((k) => toVector(k.target));
  const fovs = keys.map((k) => k.fov ?? fallback);
  const last = keys.length - 1;
  // Past either end the path is carried straight on (the missing neighbour is the mirror of the next
  // key): doubling the end key instead would slow every move into and out of its ends, so that two
  // keys with `linear` easing were not linear.
  const along = (values: readonly number[], i: number, t: number) => {
    const [b, c] = [values[i], values[i + 1]];
    const a = i > 0 ? values[i - 1] : 2 * b - c;
    const d = i + 2 <= last ? values[i + 2] : 2 * c - b;
    return spline(a, b, c, d, t);
  };
  const axis = (points: THREE.Vector3[], name: 'x' | 'y' | 'z') => points.map((p) => p[name]);
  const [px, py, pz] = [axis(positions, 'x'), axis(positions, 'y'), axis(positions, 'z')];
  const [tx, ty, tz] = [axis(targets, 'x'), axis(targets, 'y'), axis(targets, 'z')];

  return (u, out) => {
    if (last === 0) {
      out.position.copy(positions[0]);
      out.target.copy(targets[0]);
      out.fov = fovs[0];
      return out;
    }
    const x = ease(u, options.easing) * last;
    const i = Math.min(last - 1, Math.floor(x));
    const t = x - i;
    out.position.set(along(px, i, t), along(py, i, t), along(pz, i, t));
    out.target.set(along(tx, i, t), along(ty, i, t), along(tz, i, t));
    out.fov = along(fovs, i, t);
    return out;
  };
}

export interface OrbitOptions {
  /** The point turned around. */
  center: Point;
  /** Distance from the centre, measured on the ground plane; a pair runs from the first to the second. */
  radius: number | readonly [number, number];
  /** The angle, in radians from +x towards +z, at the start and at the end. */
  azimuth: readonly [number, number];
  /** Height above the centre. Default 0. */
  height?: number | readonly [number, number];
  /** Default 50. */
  fov?: number | readonly [number, number];
  /** What the camera looks at, as an offset from the centre. Default the centre itself. */
  lookOffset?: Point;
  easing?: Easing;
}

/** A turn around a point: the camera circles `center` from one azimuth to another, looking at it. */
export function orbit(options: OrbitOptions): CameraMove {
  const center = toVector(options.center);
  const target = toVector(options.lookOffset ?? [0, 0, 0]).add(center);
  const [r0, r1] = pair(options.radius);
  const [h0, h1] = pair(options.height ?? 0);
  const [f0, f1] = pair(options.fov ?? DEFAULT_FOV);
  const [a0, a1] = options.azimuth;
  return (u, out) => {
    const e = ease(u, options.easing);
    const angle = lerp(a0, a1, e);
    const radius = lerp(r0, r1, e);
    out.position.set(center.x + Math.cos(angle) * radius, center.y + lerp(h0, h1, e), center.z + Math.sin(angle) * radius);
    out.target.copy(target);
    out.fov = lerp(f0, f1, e);
    return out;
  };
}

export interface PanOptions {
  /** Where the camera stands for the whole move. */
  position: Point;
  /** What it looks at when the move starts. */
  from: Point;
  /** What it looks at when the move ends. */
  to: Point;
  /** Default 50. */
  fov?: number | readonly [number, number];
  easing?: Easing;
}

/**
 * A pan or a tilt: the camera stays where it is and its look turns from one point to another at a
 * steady angular speed (the direction is turned, not the target slid, so a wide pan does not rush
 * through its middle).
 */
export function pan(options: PanOptions): CameraMove {
  const position = toVector(options.position);
  const from = toVector(options.from).sub(position);
  const to = toVector(options.to).sub(position);
  const [d0, d1] = [from.length(), to.length()];
  if (d0 === 0 || d1 === 0) throw new Error('pan() cannot look at the point it stands on');
  from.normalize();
  to.normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(from, to);
  const [f0, f1] = pair(options.fov ?? DEFAULT_FOV);
  const identity = new THREE.Quaternion();
  const q = new THREE.Quaternion();
  return (u, out) => {
    const e = ease(u, options.easing);
    q.slerpQuaternions(identity, turn, e);
    out.position.copy(position);
    out.target.copy(from).applyQuaternion(q).multiplyScalar(lerp(d0, d1, e)).add(position);
    out.fov = lerp(f0, f1, e);
    return out;
  };
}

export interface FrameOptions {
  /** From the subject towards the camera; it need not be normalised. */
  direction: Point;
  /** Vertical field of view in degrees. */
  fov: number;
  /** Width over height of the picture. A tall picture is fitted on its width. */
  aspect: number;
  /** How much room to leave around the subject: 1 touches the edge. Default 1.1. */
  margin?: number;
}

const frameSphere = new THREE.Sphere();
const frameBox = new THREE.Box3();

/**
 * The pose from which all of `subject` is in the picture: a camera on `direction` from the
 * subject's centre, far enough back that its bounding sphere fits the narrower of the two fields
 * of view, looking at the centre. A list of points is framed by the sphere around their box.
 */
export function frameSubject(
  subject: THREE.Sphere | THREE.Box3 | readonly Point[],
  options: FrameOptions,
  out: CameraPose = createPose(),
): CameraPose {
  if (subject instanceof THREE.Sphere) frameSphere.copy(subject);
  else if (subject instanceof THREE.Box3) subject.getBoundingSphere(frameSphere);
  else {
    if (subject.length === 0) throw new Error('frameSubject() needs something to frame');
    frameBox.makeEmpty();
    for (const p of subject) frameBox.expandByPoint(toVector(p, out.target));
    frameBox.getBoundingSphere(frameSphere);
  }
  const direction = toVector(options.direction, out.position);
  if (direction.lengthSq() === 0) throw new Error('frameSubject() needs a direction to stand in');
  const vertical = THREE.MathUtils.degToRad(options.fov) / 2;
  const horizontal = Math.atan(Math.tan(vertical) * options.aspect);
  // A sphere fits a cone of half-angle a from radius / sin(a) away; a point subject still needs standing room.
  const radius = Math.max(frameSphere.radius, 1e-3) * (options.margin ?? 1.1);
  const distance = radius / Math.sin(Math.min(vertical, horizontal));
  out.position.copy(direction).normalize().multiplyScalar(distance).add(frameSphere.center);
  out.target.copy(frameSphere.center);
  out.fov = options.fov;
  return out;
}

/** One shot of a timeline: a move, and the stretch of the clock it fills. */
export interface CameraShot {
  /** For your own bookkeeping, and for `CameraTimeline.shot()`. */
  name?: string;
  /** Seconds at which the shot starts. Left out, it starts where the shot before it ends (0 for the first). */
  start?: number;
  /** Seconds at which it ends. Give this or `duration`. */
  end?: number;
  duration?: number;
  move: CameraMove;
  /**
   * The camera travels with this subject: its position is added to the move's position and target,
   * which are then offsets from the subject. A chase, or a shot riding on a vehicle.
   */
  follow?: Subject;
  /**
   * The camera stands where the move puts it and keeps this subject in frame: its position is
   * added to the move's target only.
   */
  track?: Subject;
  /**
   * A hand's worth of sway, in world units: three slow sines out of step, so a held shot is never
   * a still. It depends on the time alone.
   */
  sway?: number;
}

/** A shot as a timeline keeps it: its place on the clock worked out. */
export type ResolvedShot = CameraShot & { name: string; start: number; end: number; index: number };

const EPSILON = 1e-9;
const scratch = new THREE.Vector3();

function locate(subject: Subject, time: number, out: THREE.Vector3): THREE.Vector3 {
  return typeof subject === 'function' ? subject(time, out) : subject.getWorldPosition(out);
}

/**
 * Shots end to end on one clock. `at(time)` is the camera's pose at any moment of it, worked out
 * from the time alone: asking for 3.2 s then 1.0 s gives what asking the other way round gives.
 * Where one shot ends the next begins, which is a cut; the moment itself belongs to the later shot.
 *
 * A subject given as an `Object3D` is read where it is when `at()` is called, so seeking the
 * camera is only as repeatable as the scene around it. Give a function of time to be exact.
 */
export class CameraTimeline {
  readonly shots: readonly ResolvedShot[];
  readonly start: number;
  readonly end: number;

  constructor(shots: readonly CameraShot[]) {
    if (shots.length === 0) throw new Error('a CameraTimeline needs at least one shot');
    const resolved: ResolvedShot[] = [];
    let clock = shots[0].start ?? 0;
    shots.forEach((shot, index) => {
      const name = shot.name ?? `shot ${index + 1}`;
      const start = shot.start ?? clock;
      if (Math.abs(start - clock) > 1e-6) {
        throw new Error(`${name} starts at ${start} s but the shot before it ends at ${clock} s: shots must follow one another`);
      }
      if ((shot.end === undefined) === (shot.duration === undefined)) {
        throw new Error(`${name} needs an end or a duration, and not both`);
      }
      const end = shot.end ?? start + (shot.duration as number);
      if (!(end > start)) throw new Error(`${name} ends at ${end} s, which is not after its start at ${start} s`);
      resolved.push({ ...shot, name, start, end, index });
      clock = end;
    });
    this.shots = resolved;
    this.start = resolved[0].start;
    this.end = clock;
  }

  get duration(): number {
    return this.end - this.start;
  }

  /** The shot on screen at `time`; before the start that is the first, from the end on the last. */
  shotAt(time: number): ResolvedShot {
    let low = 0;
    let high = this.shots.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (this.shots[mid].start <= time + EPSILON) low = mid;
      else high = mid - 1;
    }
    return this.shots[low];
  }

  /** The shot called `name`, to read its times; undefined when there is none. */
  shot(name: string): ResolvedShot | undefined {
    return this.shots.find((s) => s.name === name);
  }

  /** The pose at `time`, clamped to the timeline, written into `out`. */
  at(time: number, out: CameraPose = createPose()): CameraPose {
    const t = Math.min(this.end, Math.max(this.start, time));
    const shot = this.shotAt(t);
    shot.move((t - shot.start) / (shot.end - shot.start), out);
    if (shot.follow) {
      locate(shot.follow, t, scratch);
      out.position.add(scratch);
      out.target.add(scratch);
    }
    if (shot.track) out.target.add(locate(shot.track, t, scratch));
    if (shot.sway) {
      const phase = shot.index * 1.7;
      out.position.x += shot.sway * Math.sin(t * 0.83 + phase);
      out.position.y += shot.sway * Math.sin(t * 0.61 + phase * 2.3);
      out.position.z += shot.sway * Math.sin(t * 0.47 + phase * 3.9);
    }
    return out;
  }
}

export interface CameraRigOptions {
  /** The camera to drive. Left out, the rig makes one. */
  camera?: THREE.PerspectiveCamera;
  /** Played from its start as soon as the rig is updated. */
  timeline?: CameraTimeline;
  /** Start over at the end instead of holding the last pose. */
  loop?: boolean;
  /** Seconds of timeline per second of game. Default 1. */
  rate?: number;
}

/**
 * Drives a camera along a `CameraTimeline`. Added to an `FPS` it takes the view (`viewCamera`)
 * on its first update and gives it back when removed or disposed; it keeps the camera's aspect on
 * the canvas's. For a `Game`, give it `game.camera`, disable `game.orbit` and call `update()`
 * from `onFrame`.
 *
 * `update(delta)` plays forward; `seek(time)` puts the camera at a moment whatever came before,
 * which is what a frame-stepped capture calls.
 */
export class CameraRig extends GraphicEntity {
  readonly camera: THREE.PerspectiveCamera;
  timeline?: CameraTimeline;
  /** Seconds on the timeline's clock. */
  time = 0;
  playing = false;
  loop: boolean;
  rate: number;
  /** Called once each time a timeline that does not loop reaches its end. */
  onEnd?: () => void;

  private readonly pose = createPose();
  private readonly size = new THREE.Vector2();
  private game?: BaseGame;
  private previousView?: THREE.Camera;

  constructor(options: CameraRigOptions = {}) {
    super();
    this.camera = options.camera ?? new THREE.PerspectiveCamera(DEFAULT_FOV, 1, 0.1, 4000);
    // In the scene graph, so what is attached to the camera is drawn; a camera that already has a parent keeps it.
    if (!this.camera.parent) this.three.add(this.camera);
    this.loop = options.loop ?? false;
    this.rate = options.rate ?? 1;
    if (options.timeline) this.play(options.timeline);
  }

  /** Plays `timeline` (or the current one again) from `from`, its start by default. */
  play(timeline: CameraTimeline | undefined = this.timeline, from?: number): this {
    if (!timeline) throw new Error('CameraRig.play() needs a timeline');
    this.timeline = timeline;
    this.playing = true;
    return this.seek(from ?? timeline.start);
  }

  /** Holds the camera where it is; `resume()` or `play()` goes on. */
  pause(): this {
    this.playing = false;
    return this;
  }

  resume(): this {
    this.playing = this.timeline !== undefined;
    return this;
  }

  /** Puts the camera at `time` on the timeline, clamped to it. It does not start or stop playing. */
  seek(time: number): this {
    const timeline = this.timeline;
    if (!timeline) throw new Error('CameraRig.seek() needs a timeline: call play() first');
    this.time = Math.min(timeline.end, Math.max(timeline.start, time));
    return this.apply(timeline.at(this.time, this.pose));
  }

  /** Puts the camera at `pose`: a way to place it by hand, or to use a move without a timeline. */
  apply(pose: CameraPose): this {
    this.camera.position.copy(pose.position);
    this.camera.lookAt(pose.target);
    if (this.camera.fov !== pose.fov) {
      this.camera.fov = pose.fov;
      this.camera.updateProjectionMatrix();
    }
    return this;
  }

  /** Makes `game` draw through this camera. An `FPS` the rig was added to is taken on its first update. */
  attach(game: BaseGame): this {
    if (this.game === game) return this;
    this.release();
    this.game = game;
    this.previousView = game.viewCamera;
    game.viewCamera = this.camera;
    return this;
  }

  /** Gives the view back to whatever had it, unless something else has taken it since. */
  release(): this {
    if (this.game?.viewCamera === this.camera) this.game.viewCamera = this.previousView;
    this.game = undefined;
    this.previousView = undefined;
    return this;
  }

  update(delta: number = 0, engine?: BaseGame): void {
    if (this.disposed) return;
    if (engine && !this.game) this.attach(engine);
    const renderer = this.game?.renderer;
    if (renderer) {
      renderer.getSize(this.size);
      const aspect = this.size.y > 0 ? this.size.x / this.size.y : this.camera.aspect;
      if (Math.abs(aspect - this.camera.aspect) > 1e-6) {
        this.camera.aspect = aspect;
        this.camera.updateProjectionMatrix();
      }
    }
    const timeline = this.timeline;
    if (!timeline || !this.playing) return;
    let time = this.time + delta * this.rate;
    if (time >= timeline.end) {
      if (this.loop) time = timeline.start + ((time - timeline.start) % timeline.duration);
      else {
        this.seek(timeline.end);
        this.playing = false;
        this.onEnd?.();
        return;
      }
    }
    this.seek(time);
  }

  dispose(): void {
    if (this.disposed) return;
    this.release();
    this.playing = false;
    super.dispose();
  }
}
