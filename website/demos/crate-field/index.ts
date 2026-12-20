import * as THREE from 'three';

import { FPS } from 'marble3';
import { CameraRig, CameraTimeline, ease, frameSubject, orbit, pan, travel, type CameraMove } from 'marble3/camera';
import { GraphicEntity, InstancedBatch, type PhysicEntity } from 'marble3/entity';
import { defaultLights } from 'marble3/lights';
import { Box, Sphere } from 'marble3/object';

import { playerAtCamera, type MountExample } from '../example';

const SIDE = 48; // crates per row: 2,304 minus the clearing
const SPACING = 2.2;
const BALL_LIFE = 8; // seconds a ball stays before it is removed
const BALLS_PER_SECOND = 12;

// mulberry32: the same field on every visit.
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/* Thousands of static crates and a rain of balls, each kind drawn by one InstancedBatch: two draw
   calls for the lot, plus one per batch in the shadow pass. */
export const mount: MountExample = () => {
  const fps = new FPS();
  const r = random(1353);
  const half = (SIDE * SPACING) / 2;
  fps.scene.add(defaultLights({ shadowExtent: half + 4 }));
  fps.renderer.setClearColor(0x9cc4e4);

  const ground = new THREE.MeshStandardMaterial({ color: 0x6f8f5a, roughness: 1 });
  const wood = new THREE.MeshStandardMaterial({ color: 0xb08a5a, roughness: 0.8 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xd9553b, roughness: 0.4 });
  fps.add(new Box({ width: half * 2 + 8, height: 1, depth: half * 2 + 8, mass: 0, position: new THREE.Vector3(0, -0.5, 0), material: ground }));

  const crates = new InstancedBatch({ geometry: new THREE.BoxGeometry(1, 1, 1), material: wood, capacity: SIDE * SIDE });
  const balls = new InstancedBatch({ geometry: new THREE.SphereGeometry(0.5, 24, 12), material: paint, capacity: 128 });
  fps.add(crates);
  fps.add(balls);

  // Static crates of every height, leaving a clearing in the middle for the player.
  let crateCount = 0;
  for (let i = 0; i < SIDE; i++) {
    for (let j = 0; j < SIDE; j++) {
      const x = (i + 0.5) * SPACING - half;
      const z = (j + 0.5) * SPACING - half;
      if (Math.hypot(x, z) < 8) continue;
      const height = 0.6 + r() * r() * 3;
      const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI);
      fps.add(new Box({ width: 1.2, height, depth: 1.2, mass: 0, batch: crates, position: new THREE.Vector3(x, height / 2, z), quaternion: turn }));
      crateCount++;
    }
  }

  // Balls dropped over the field, each removed after BALL_LIFE seconds: the batch fills the slot
  // a removed ball leaves, and every other ball keeps its instance.
  const live: Array<{ ball: PhysicEntity; age: number }> = [];
  let owed = 0;
  let shown = '';
  const rain = Object.assign(new GraphicEntity(), {
    update(delta: number) {
      owed += delta * BALLS_PER_SECOND;
      for (; owed >= 1; owed--) {
        const position = new THREE.Vector3((r() - 0.5) * half * 1.6, 12 + r() * 6, (r() - 0.5) * half * 1.6);
        const ball = new Sphere({ radius: 0.35 + r() * 0.3, batch: balls, position });
        fps.add(ball);
        live.push({ ball, age: 0 });
      }
      for (const entry of live) entry.age += delta;
      while (live.length && live[0].age > BALL_LIFE) fps.remove(live.shift()!.ball);
      // info counts the last frame's main pass; the shadow pass adds one call per batch.
      const calls = fps.renderer.info.render.calls;
      const line = `${crateCount} crates · ${live.length} balls · ${calls} draw calls`;
      if (calls && line !== shown) {
        shown = line;
        fps.hud.text('count', line, 'top');
      }
    },
  });
  fps.add(rain);

  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 500);
  const element = fps.start({ camera });

  // The tour is four shots on a loop. The last pulls back until the whole field fits the picture,
  // whatever its shape: the preview box here, the whole window on the play page.
  const field = new THREE.Box3(new THREE.Vector3(-half, 0, -half), new THREE.Vector3(half, 4, half));
  const pullBack: CameraMove = (u, out) =>
    frameSubject(field, { direction: [0.5, 0.6, 1], fov: 60, aspect: camera.aspect, margin: 0.35 + 0.3 * ease(u) }, out);
  const shots = new CameraTimeline([
    { name: 'over the field', duration: 14, move: orbit({ center: [0, 0, 0], radius: [half * 0.55, half * 0.3], azimuth: [0.4, 2.2], height: [16, 9], fov: 60, lookOffset: [0, 1, 0] }) },
    {
      name: 'down a row',
      duration: 10,
      move: travel(
        [
          { position: [-half * 0.8, 2.2, 3], target: [-half * 0.2, 1.5, 0] },
          { position: [-half * 0.3, 3, 2], target: [half * 0.3, 1.2, -2] },
          { position: [half * 0.4, 5.5, -1], target: [half * 0.9, 1, -4] },
        ],
        { fov: 60 },
      ),
    },
    { name: 'across the rain', duration: 8, move: pan({ position: [0, 7, 0], from: [half, 3, -half * 0.4], to: [-half * 0.3, 2, half], fov: [60, 50] }) },
    { name: 'the whole field', duration: 10, move: pullBack, sway: 0.05 },
  ]);
  const rig = new CameraRig({ camera }).play(shots).pause();

  return {
    game: fps,
    element,
    camera,
    tour(seconds) {
      rig.seek(seconds % shots.duration);
    },
    play: playerAtCamera(fps, camera),
    dispose() {
      // Batches free their geometry; materials stay with whoever made them.
      for (const m of [ground, wood, paint]) m.dispose();
    },
  };
};
