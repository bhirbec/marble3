import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

import {
  CameraRig,
  CameraTimeline,
  createPose,
  ease,
  frameSubject,
  orbit,
  pan,
  travel,
  type CameraMove,
  type CameraPose,
  type Easing,
} from '../../src/camera';
import type { BaseGame } from '../../src/index';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const at = (move: CameraMove, u: number) => move(u, createPose());
const xyz = (p: THREE.Vector3) => [p.x, p.y, p.z];
const close = (actual: THREE.Vector3, expected: readonly number[], digits = 6) =>
  xyz(actual).forEach((n, i) => expect(n).toBeCloseTo(expected[i], digits));

/* What a rig uses of a game: the view slot, and the canvas size it reads the aspect from. */
const fakeGame = (width = 1600, height = 900, viewCamera?: THREE.Camera) => {
  const size = { width, height };
  const game = {
    viewCamera,
    renderer: { getSize: (out: THREE.Vector2) => out.set(size.width, size.height) },
  } as unknown as BaseGame;
  return { game, size };
};

describe('ease', () => {
  const named: Easing[] = ['linear', 'in', 'out', 'inOut', 'glide'];

  it('runs every named curve from 0 to 1 without going back, and clamps outside', () => {
    for (const easing of named) {
      expect(ease(0, easing)).toBe(0);
      expect(ease(1, easing)).toBeCloseTo(1, 12);
      expect(ease(-3, easing)).toBe(0);
      expect(ease(7, easing)).toBeCloseTo(1, 12);
      for (let i = 1; i <= 200; i++) expect(ease(i / 200, easing)).toBeGreaterThanOrEqual(ease((i - 1) / 200, easing));
    }
  });

  it('glides by default: eased, symmetric, and never at rest where inOut stops dead', () => {
    const step = 1e-4;
    expect(ease(0.5)).toBeCloseTo(0.5, 12);
    expect(ease(0.25)).toBeLessThan(0.25);
    expect(ease(0.25) + ease(0.75)).toBeCloseTo(1, 12);
    expect(ease(step)).toBeGreaterThan(0.5 * step);
    expect(1 - ease(1 - step)).toBeGreaterThan(0.5 * step);
    expect(ease(step, 'inOut')).toBeLessThan(0.01 * step);
  });

  it('takes a function, handing it the clamped progress', () => {
    const seen: number[] = [];
    const square = (u: number) => { seen.push(u); return u * u; };
    expect(ease(0.5, square)).toBe(0.25);
    expect(ease(4, square)).toBe(1);
    expect(seen).toEqual([0.5, 1]);
  });
});

describe('travel', () => {
  it('holds one key, whatever the progress', () => {
    const move = travel([{ position: [1, 2, 3], target: [0, 0, 0], fov: 35 }]);
    for (const u of [0, 0.3, 1]) {
      const pose = at(move, u);
      close(pose.position, [1, 2, 3]);
      close(pose.target, [0, 0, 0]);
      expect(pose.fov).toBe(35);
    }
  });

  it('runs two keys as a straight line, the field of view with them', () => {
    const move = travel(
      [{ position: [0, 0, 10], target: [0, 0, 0], fov: 40 }, { position: [8, 4, 10], target: [2, 0, 0], fov: 20 }],
      { easing: 'linear' },
    );
    const pose = at(move, 0.25);
    close(pose.position, [2, 1, 10]);
    close(pose.target, [0.5, 0, 0]);
    expect(pose.fov).toBeCloseTo(35, 9);
  });

  it('passes through every key of a longer path and rounds its corners', () => {
    const keys = [
      { position: v(0, 0, 0), target: v(0, 0, -5) },
      { position: v(6, 0, 0), target: v(6, 0, -5) },
      { position: v(6, 0, 6), target: v(6, 2, 1) },
      { position: v(0, 3, 6), target: v(0, 2, 1) },
    ];
    const move = travel(keys, { easing: 'linear', fov: 44 });
    keys.forEach((key, i) => {
      const pose = at(move, i / 3);
      close(pose.position, xyz(key.position));
      close(pose.target, xyz(key.target));
      expect(pose.fov).toBeCloseTo(44, 9);
    });
    // At the corner (the second key) the heading just before is the heading just after: no kink.
    const heading = (u0: number, u1: number) => at(move, u1).position.sub(at(move, u0).position).normalize();
    const before = heading(1 / 3 - 1e-4, 1 / 3);
    const after = heading(1 / 3, 1 / 3 + 1e-4);
    expect(before.dot(after)).toBeGreaterThan(0.9999);
    // And it really turned: a polyline through the keys would have a right angle there.
    expect(heading(0, 0.01).dot(heading(0.6, 0.61))).toBeLessThan(0.2);
  });

  it('eases the whole move, not each leg', () => {
    const keys = [0, 1, 2].map((i) => ({ position: v(i * 10, 0, 0), target: v(i * 10, 0, -1) }));
    const eased = travel(keys, { easing: 'inOut' });
    expect(at(eased, 0.5).position.x).toBeCloseTo(10, 9);
    expect(at(eased, 0.25).position.x).toBeCloseTo(20 * ease(0.25, 'inOut'), 9);
    expect(at(eased, 0.25).position.x).toBeLessThan(5);
  });

  it('writes into the pose it is given, clamps its progress, and refuses no keys', () => {
    const move = travel([{ position: [0, 0, 0], target: [0, 0, -1] }, { position: [4, 0, 0], target: [4, 0, -1] }]);
    const out = createPose();
    expect(move(0.5, out)).toBe(out);
    close(move(-2, out).position, [0, 0, 0]);
    close(move(9, out).position, [4, 0, 0]);
    expect(out.fov).toBe(50);
    expect(() => travel([])).toThrow(/at least one key/);
  });

  it('does not keep the vectors it was given', () => {
    const position = v(1, 1, 1);
    const move = travel([{ position, target: [0, 0, 0] }]);
    position.set(9, 9, 9);
    close(at(move, 0).position, [1, 1, 1]);
  });
});

describe('orbit', () => {
  it('circles the centre at its radius, from one azimuth to the other, looking at it', () => {
    const move = orbit({ center: [1, 2, 3], radius: 5, azimuth: [0, Math.PI / 2], height: 1.5, fov: 30, easing: 'linear' });
    close(at(move, 0).position, [6, 3.5, 3]);
    close(at(move, 1).position, [1, 3.5, 8]);
    for (const u of [0, 0.13, 0.5, 0.77, 1]) {
      const pose = at(move, u);
      expect(Math.hypot(pose.position.x - 1, pose.position.z - 3)).toBeCloseTo(5, 9);
      close(pose.target, [1, 2, 3]);
      expect(pose.fov).toBe(30);
    }
  });

  it('spirals when radius, height and field of view are pairs, and can look beside the centre', () => {
    const move = orbit({
      center: v(0, 0, 0), radius: [10, 4], azimuth: [0, Math.PI], height: [0, 6], fov: [50, 20],
      lookOffset: [0, 1, 0], easing: 'linear',
    });
    const mid = at(move, 0.5);
    close(mid.position, [0, 3, 7]);
    expect(mid.fov).toBeCloseTo(35, 9);
    close(mid.target, [0, 1, 0]);
    close(at(move, 1).position, [-4, 6, 0]);
  });

  it('turns more than once round when asked to', () => {
    const move = orbit({ center: [0, 0, 0], radius: 2, azimuth: [0, 4 * Math.PI], easing: 'linear' });
    close(at(move, 0.25).position, [-2, 0, 0]);
    close(at(move, 0.5).position, [2, 0, 0]);
  });
});

describe('pan', () => {
  const move = pan({ position: [0, 2, 0], from: [10, 2, 0], to: [0, 2, 4], fov: [50, 40], easing: 'linear' });

  it('stays where it stands and ends looking exactly at its two points', () => {
    for (const u of [0, 0.4, 1]) close(at(move, u).position, [0, 2, 0]);
    close(at(move, 0).target, [10, 2, 0]);
    close(at(move, 1).target, [0, 2, 4]);
    expect(at(move, 0.5).fov).toBeCloseTo(45, 9);
  });

  it('turns at a steady angular speed, where sliding the target would rush the middle', () => {
    const direction = (u: number) => at(move, u).target.sub(v(0, 2, 0)).normalize();
    const angles = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((u) => direction(u - 0.1).angleTo(direction(u)));
    for (const a of angles) expect(a).toBeCloseTo(Math.PI / 20, 9);
    expect(direction(0.5).angleTo(direction(0))).toBeCloseTo(Math.PI / 4, 9);
  });

  it('refuses to look at the point it stands on', () => {
    expect(() => pan({ position: [1, 1, 1], from: [1, 1, 1], to: [0, 0, 0] })).toThrow(/stands on/);
  });
});

describe('frameSubject', () => {
  /* The outline of a sphere and its poles, as seen through a camera placed at `pose`. */
  const extent = (sphere: THREE.Sphere, pose: CameraPose, aspect: number) => {
    const camera = new THREE.PerspectiveCamera(pose.fov, aspect, 0.1, 5000);
    camera.position.copy(pose.position);
    camera.lookAt(pose.target);
    camera.updateMatrixWorld(true);
    let [x, y] = [0, 0];
    for (let i = 0; i < 400; i++) {
      const p = new THREE.Vector3().setFromSphericalCoords(sphere.radius, Math.acos(1 - 2 * (i + 0.5) / 400), i * 2.399963).add(sphere.center);
      p.project(camera);
      x = Math.max(x, Math.abs(p.x));
      y = Math.max(y, Math.abs(p.y));
    }
    return { x, y };
  };

  const sphere = new THREE.Sphere(v(3, 1, -2), 4);

  it.each([[16 / 9, 'y'], [9 / 16, 'x'], [1, 'y']] as const)(
    'fits a sphere in a picture of aspect %f, touching the edge of its narrower side',
    (aspect, tight) => {
      const pose = frameSubject(sphere, { direction: [1, 0.4, 2], fov: 40, aspect, margin: 1 });
      const seen = extent(sphere, pose, aspect);
      expect(seen.x).toBeLessThanOrEqual(1.0001);
      expect(seen.y).toBeLessThanOrEqual(1.0001);
      expect(seen[tight]).toBeGreaterThan(0.985);
      close(pose.target, [3, 1, -2]);
      expect(pose.fov).toBe(40);
      // On the direction asked for, however long that vector was.
      const stand = pose.position.clone().sub(sphere.center).normalize();
      expect(stand.dot(v(1, 0.4, 2).normalize())).toBeCloseTo(1, 9);
    },
  );

  it('leaves a tenth of room by default, and more when asked', () => {
    const options = { direction: [0, 0, 1], fov: 50, aspect: 9 / 16 } as const;
    const tight = frameSubject(sphere, { ...options, margin: 1 }).position.distanceTo(sphere.center);
    expect(frameSubject(sphere, options).position.distanceTo(sphere.center)).toBeCloseTo(tight * 1.1, 9);
    expect(frameSubject(sphere, { ...options, margin: 2 }).position.distanceTo(sphere.center)).toBeCloseTo(tight * 2, 9);
    expect(extent(sphere, frameSubject(sphere, options), 9 / 16).x).toBeLessThan(0.93);
  });

  it('frames a box and a list of points by the sphere around them', () => {
    const box = new THREE.Box3(v(-1, 0, -2), v(5, 2, 2));
    const options = { direction: v(0, 1, 1), fov: 45, aspect: 9 / 16 };
    const fromBox = frameSubject(box, options);
    const fromPoints = frameSubject([[-1, 0, -2], v(5, 2, 2), [2, 1, 0]], options);
    close(fromPoints.position, xyz(fromBox.position));
    close(fromBox.target, [2, 1, 0]);
    const around = box.getBoundingSphere(new THREE.Sphere());
    const seen = extent(around, fromBox, 9 / 16);
    expect(Math.max(seen.x, seen.y)).toBeLessThan(1);
  });

  it('gives a single point standing room, writes into the pose it is given, and refuses nothing', () => {
    const out = createPose();
    const pose = frameSubject([[2, 2, 2]], { direction: [0, 0, 1], fov: 60, aspect: 1 }, out);
    expect(pose).toBe(out);
    expect(pose.position.z).toBeGreaterThan(2);
    expect(Number.isFinite(pose.position.z)).toBe(true);
    expect(() => frameSubject([], { direction: [0, 0, 1], fov: 60, aspect: 1 })).toThrow(/something to frame/);
    expect(() => frameSubject(sphere, { direction: [0, 0, 0], fov: 60, aspect: 1 })).toThrow(/direction/);
  });
});

describe('CameraTimeline', () => {
  const along = (x0: number, x1: number) =>
    travel([{ position: [x0, 0, 0], target: [x0, 0, -1] }, { position: [x1, 0, 0], target: [x1, 0, -1] }], { easing: 'linear' });

  it('lays shots end to end from durations, ends, or both', () => {
    const timeline = new CameraTimeline([
      { name: 'in', duration: 2, move: along(0, 2) },
      { name: 'across', end: 5, move: along(10, 13) },
      { start: 5, duration: 1, move: along(20, 21) },
    ]);
    expect(timeline.shots.map((s) => [s.name, s.start, s.end])).toEqual([['in', 0, 2], ['across', 2, 5], ['shot 3', 5, 6]]);
    expect([timeline.start, timeline.end, timeline.duration]).toEqual([0, 6, 6]);
    expect(timeline.shot('across')?.index).toBe(1);
    expect(timeline.shot('nowhere')).toBeUndefined();
  });

  it('starts where its first shot says, which need not be zero', () => {
    const timeline = new CameraTimeline([{ start: 48, duration: 4, move: along(0, 4) }, { duration: 4, move: along(4, 8) }]);
    expect([timeline.start, timeline.end]).toEqual([48, 56]);
    expect(timeline.at(50).position.x).toBeCloseTo(2, 9);
  });

  it('refuses a gap, an overlap, a shot with no length and a shot with two', () => {
    const move = along(0, 1);
    expect(() => new CameraTimeline([])).toThrow(/at least one shot/);
    expect(() => new CameraTimeline([{ duration: 2, move }, { name: 'late', start: 3, duration: 1, move }])).toThrow(/late starts at 3 s.*ends at 2 s/);
    expect(() => new CameraTimeline([{ duration: 2, move }, { name: 'early', start: 1, duration: 1, move }])).toThrow(/early starts at 1 s/);
    expect(() => new CameraTimeline([{ name: 'none', move }])).toThrow(/none needs an end or a duration/);
    expect(() => new CameraTimeline([{ name: 'both', end: 2, duration: 2, move }])).toThrow(/not both/);
    expect(() => new CameraTimeline([{ name: 'back', start: 4, end: 4, move }])).toThrow(/back ends at 4 s/);
    expect(() => new CameraTimeline([{ name: 'neg', duration: -1, move }])).toThrow(/neg ends at -1 s/);
  });

  const timeline = new CameraTimeline([
    { name: 'a', duration: 2, move: along(0, 2) },
    { name: 'b', duration: 2, move: along(100, 102) },
  ]);

  it('cuts where one shot ends, the moment itself belonging to the later shot', () => {
    expect(timeline.shotAt(1.999).name).toBe('a');
    expect(timeline.shotAt(2).name).toBe('b');
    expect(timeline.at(1.999).position.x).toBeCloseTo(1.999, 9);
    expect(timeline.at(2).position.x).toBeCloseTo(100, 9);
    expect(timeline.at(4).position.x).toBeCloseTo(102, 9);
  });

  it('holds its first and last poses outside its length', () => {
    expect(timeline.shotAt(-5).name).toBe('a');
    expect(timeline.shotAt(99).name).toBe('b');
    expect(timeline.at(-5).position.x).toBeCloseTo(0, 9);
    expect(timeline.at(99).position.x).toBeCloseTo(102, 9);
  });

  it('gives the same pose for a time however it was reached', () => {
    const rich = new CameraTimeline([
      { duration: 3, move: orbit({ center: [0, 0, 0], radius: [8, 3], azimuth: [0, 5], height: [1, 4] }), sway: 0.05 },
      { duration: 2, move: pan({ position: [0, 1, 0], from: [5, 1, 0], to: [0, 1, 5] }), track: (t, out) => out.set(0, Math.sin(t), 0) },
      { duration: 4, move: travel([{ position: [0, 2, 9], target: [0, 0, 0] }, { position: [3, 2, 6], target: [0, 1, 0] }, { position: [6, 5, 0], target: [0, 2, 0] }]), follow: (t, out) => out.set(t, 0, -t) },
    ]);
    const times = Array.from({ length: 91 }, (_, i) => i * 0.1);
    const forward = times.map((t) => rich.at(t));
    const shuffled = [...times.keys()].sort((a, b) => ((a * 37) % 91) - ((b * 37) % 91));
    const out = createPose();
    for (const i of shuffled) {
      const pose = rich.at(times[i], out);
      close(pose.position, xyz(forward[i].position), 12);
      close(pose.target, xyz(forward[i].target), 12);
      expect(pose.fov).toBe(forward[i].fov);
    }
  });

  it('follows a subject with the whole camera, and tracks one with the look alone', () => {
    const subject = (t: number, out: THREE.Vector3) => out.set(10 * t, 0, 0);
    const move = travel([{ position: [0, 2, 6], target: [0, 1, 0] }]);
    const following = new CameraTimeline([{ duration: 4, move, follow: subject }]);
    close(following.at(3).position, [30, 2, 6]);
    close(following.at(3).target, [30, 1, 0]);
    const tracking = new CameraTimeline([{ duration: 4, move, track: subject }]);
    close(tracking.at(3).position, [0, 2, 6]);
    close(tracking.at(3).target, [30, 1, 0]);
  });

  it('reads an object subject where it is in the world when asked', () => {
    const parent = new THREE.Group();
    parent.position.set(0, 5, 0);
    const car = new THREE.Object3D();
    parent.add(car);
    const chase = new CameraTimeline([{ duration: 2, move: travel([{ position: [0, 1, 4], target: [0, 0, 0] }]), follow: car }]);
    car.position.set(7, 0, 0);
    parent.updateMatrixWorld(true);
    close(chase.at(1).position, [7, 6, 4]);
    car.position.set(-2, 0, 1);
    parent.updateMatrixWorld(true);
    close(chase.at(1).target, [-2, 5, 1]);
  });

  it('sways a held shot by no more than asked, the same way every time, and not at all at zero', () => {
    const move = travel([{ position: [1, 1, 1], target: [0, 0, 0] }]);
    const held = new CameraTimeline([{ duration: 10, move }]);
    const swaying = new CameraTimeline([{ duration: 10, move, sway: 0.1 }]);
    let moved = 0;
    for (let i = 0; i <= 100; i++) {
      const t = i / 10;
      close(held.at(t).position, [1, 1, 1], 12);
      const offset = swaying.at(t).position.sub(v(1, 1, 1));
      for (const n of xyz(offset)) expect(Math.abs(n)).toBeLessThanOrEqual(0.1 + 1e-12);
      moved = Math.max(moved, offset.length());
      close(swaying.at(t).position, xyz(swaying.at(t).position), 12);
      close(swaying.at(t).target, [0, 0, 0], 12);
    }
    expect(moved).toBeGreaterThan(0.05);
    expect(swaying.at(3.1).position.distanceTo(swaying.at(3.2).position)).toBeLessThan(0.02);
  });
});

describe('CameraRig', () => {
  const line = () =>
    new CameraTimeline([
      { duration: 2, move: travel([{ position: [0, 1, 10], target: [0, 1, 0], fov: 50 }, { position: [4, 1, 10], target: [4, 1, 0], fov: 30 }], { easing: 'linear' }) },
      { duration: 2, move: travel([{ position: [0, 9, 0.001], target: [0, 0, 0], fov: 60 }]) },
    ]);
  const facing = (camera: THREE.Camera) => camera.getWorldDirection(new THREE.Vector3());

  it('makes a camera under its own node, and leaves a camera that has a parent where it is', () => {
    const rig = new CameraRig();
    expect(rig.camera.parent).toBe(rig.three);
    const scene = new THREE.Scene();
    const mine = new THREE.PerspectiveCamera();
    scene.add(mine);
    expect(new CameraRig({ camera: mine }).camera.parent).toBe(scene);
  });

  it('seeks: the camera is at the pose, looking at its target, with the field of view applied', () => {
    const rig = new CameraRig().play(line());
    const update = vi.spyOn(rig.camera, 'updateProjectionMatrix');
    rig.seek(1);
    close(rig.camera.position, [2, 1, 10]);
    close(facing(rig.camera), [0, 0, -1]);
    expect(rig.camera.fov).toBeCloseTo(40, 9);
    expect(update).toHaveBeenCalledTimes(1);
    rig.seek(3);
    close(rig.camera.position, [0, 9, 0.001]);
    expect(facing(rig.camera).y).toBeLessThan(-0.999);
    expect(rig.camera.fov).toBe(60);
    // The same field of view again costs no new projection.
    rig.seek(3.5);
    expect(update).toHaveBeenCalledTimes(2);
    expect(rig.seek(99).time).toBe(4);
    expect(rig.seek(-1).time).toBe(0);
  });

  it('plays forward by the time it is given, at its rate, from the start it is told', () => {
    const rig = new CameraRig({ timeline: line() });
    expect([rig.playing, rig.time]).toEqual([true, 0]);
    rig.update(0.5);
    expect(rig.time).toBeCloseTo(0.5, 12);
    close(rig.camera.position, [1, 1, 10]);
    rig.rate = 2;
    rig.update(0.25);
    expect(rig.time).toBeCloseTo(1, 12);
    rig.play(undefined, 1.5);
    expect(rig.time).toBe(1.5);
    close(rig.camera.position, [3, 1, 10]);
  });

  it('stepped a frame at a time lands where seeking that frame lands', () => {
    const timeline = new CameraTimeline([
      { duration: 1.5, move: orbit({ center: [0, 1, 0], radius: [9, 4], azimuth: [0.3, 2.6], height: [2, 5], fov: [50, 35] }), sway: 0.04 },
      { duration: 1.5, move: travel([{ position: [3, 2, 8], target: [0, 1, 0] }, { position: [-2, 4, 5], target: [0, 2, 0] }, { position: [-6, 3, -1], target: [0, 1, 0] }]) },
    ]);
    const stepped = new CameraRig({ timeline });
    const sought = new CameraRig().play(timeline).pause();
    for (let frame = 1; frame <= 170; frame++) {
      stepped.update(1 / 60);
      sought.seek(frame / 60);
      close(stepped.camera.position, xyz(sought.camera.position), 9);
      expect(stepped.camera.quaternion.angleTo(sought.camera.quaternion)).toBeLessThan(1e-6);
      expect(stepped.camera.fov).toBeCloseTo(sought.camera.fov, 9);
    }
  });

  it('holds its last pose at the end, stops, and says so once', () => {
    const rig = new CameraRig({ timeline: line() });
    const ended = vi.fn();
    rig.onEnd = ended;
    rig.update(3.9);
    expect(ended).not.toHaveBeenCalled();
    rig.update(0.5);
    expect([rig.time, rig.playing]).toEqual([4, false]);
    close(rig.camera.position, [0, 9, 0.001]);
    rig.update(1);
    rig.update(1);
    expect(ended).toHaveBeenCalledTimes(1);
    rig.play();
    expect([rig.time, rig.playing]).toEqual([0, true]);
  });

  it('loops when asked, carrying the overshoot into the next lap', () => {
    const rig = new CameraRig({ timeline: line(), loop: true });
    const ended = vi.fn();
    rig.onEnd = ended;
    rig.update(4.5);
    expect(rig.time).toBeCloseTo(0.5, 12);
    expect(rig.playing).toBe(true);
    rig.update(9);
    expect(rig.time).toBeCloseTo(1.5, 9);
    expect(ended).not.toHaveBeenCalled();
  });

  it('pauses and resumes without losing its place', () => {
    const rig = new CameraRig({ timeline: line() });
    rig.update(1);
    rig.pause().update(1);
    expect(rig.time).toBe(1);
    rig.resume().update(0.5);
    expect(rig.time).toBeCloseTo(1.5, 12);
    expect(new CameraRig().resume().playing).toBe(false);
  });

  it('needs a timeline to seek or play, and can be placed by hand without one', () => {
    const rig = new CameraRig();
    expect(() => rig.seek(1)).toThrow(/needs a timeline/);
    expect(() => rig.play()).toThrow(/needs a timeline/);
    rig.update(1);
    rig.apply(frameSubject(new THREE.Sphere(v(0, 0, 0), 2), { direction: [0, 0, 1], fov: 30, aspect: 1 }));
    expect(rig.camera.position.z).toBeGreaterThan(2);
    expect(rig.camera.fov).toBe(30);
  });

  it('takes the view of the game it is updated in, and gives back the one that was there', () => {
    const before = new THREE.PerspectiveCamera();
    const { game } = fakeGame(1600, 900, before);
    const rig = new CameraRig({ timeline: line() });
    rig.update(0, game);
    expect(game.viewCamera).toBe(rig.camera);
    rig.update(1 / 60, game);
    expect(game.viewCamera).toBe(rig.camera);
    rig.dispose();
    expect(game.viewCamera).toBe(before);
    expect(rig.playing).toBe(false);
  });

  it('does not take back a view something else has taken since', () => {
    const { game } = fakeGame();
    const rig = new CameraRig().attach(game);
    const other = new THREE.PerspectiveCamera();
    game.viewCamera = other;
    rig.release();
    expect(game.viewCamera).toBe(other);
  });

  it('moves from one game to another, restoring the first', () => {
    const [a, b] = [fakeGame().game, fakeGame().game];
    const rig = new CameraRig().attach(a).attach(a);
    expect(a.viewCamera).toBe(rig.camera);
    rig.attach(b);
    expect(a.viewCamera).toBeUndefined();
    expect(b.viewCamera).toBe(rig.camera);
  });

  it("keeps the camera's aspect on the canvas's, landscape or portrait", () => {
    const { game, size } = fakeGame(1920, 1080);
    const rig = new CameraRig({ timeline: line() });
    rig.update(0, game);
    expect(rig.camera.aspect).toBeCloseTo(16 / 9, 9);
    const update = vi.spyOn(rig.camera, 'updateProjectionMatrix');
    rig.pause().update(1 / 60, game);
    expect(update).not.toHaveBeenCalled();
    Object.assign(size, { width: 1080, height: 1920 });
    rig.update(1 / 60, game);
    expect(rig.camera.aspect).toBeCloseTo(9 / 16, 9);
    expect(update).toHaveBeenCalledTimes(1);
    size.height = 0; // a canvas not laid out yet
    rig.update(1 / 60, game);
    expect(rig.camera.aspect).toBeCloseTo(9 / 16, 9);
  });

  it('disposes once, leaves the scene, and ignores updates afterwards', () => {
    const scene = new THREE.Scene();
    const { game } = fakeGame();
    const rig = new CameraRig({ timeline: line() });
    scene.add(rig.three);
    rig.update(1, game);
    rig.dispose();
    rig.dispose();
    expect(rig.three.parent).toBeNull();
    expect(game.viewCamera).toBeUndefined();
    rig.update(1, game);
    expect(game.viewCamera).toBeUndefined();
    expect(rig.time).toBe(1);
  });
});
