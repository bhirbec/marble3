import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FPS } from 'marble3';
import type { GraphicEntity } from 'marble3/entity';
import { CreatePhysics } from 'marble3/physics';
import { Player, type PlayerInput } from 'marble3/player';

import { Miner } from './miner';
import { Quarry } from './quarry';
import { CENTRE, WIDTH } from './seed';
import type { SeedWorld } from './world';

/* The rim of the asteroid, where the owner's game froze: a view ray past the rim fell below the
   "no ground" sentinel and was taken for ground off the map, then read a column that is not there.
   The world runs headless here (Bullet without a renderer); the Miner is the real one. */

const ROBOT = { radius: 2, height: 13.6, eyeHeight: 13, walkSpeed: 7.5, jumpSpeed: 6.5, stepHeight: 2.2, fallReset: 60 };
const EDGE = 78;

let quarry: Quarry;
beforeEach(() => {
  quarry = new Quarry();
  quarry.generate();
});
afterEach(() => quarry.dispose());

/** Where on the rim a direction meets it, standing on the ground. */
const rim = (angle: number, d = EDGE - 1) => {
  const [x, z] = [Math.floor(CENTRE + Math.cos(angle) * d), Math.floor(CENTRE + Math.sin(angle) * d)];
  return new THREE.Vector3(x + 0.5, quarry.heightMap[x][z], z + 0.5);
};

describe('Quarry at the rim and past the map', () => {
  it('never takes space past the rim for ground, at any pitch, from any side', () => {
    const dir = new THREE.Vector3();
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      const eye = rim(a).setY(rim(a).y + 13);
      for (const pitch of [0, -0.2, -0.5, -0.9, -1.3]) {
        dir.set(Math.cos(a) * Math.cos(pitch), Math.sin(pitch), Math.sin(a) * Math.cos(pitch));
        const hit = quarry.raycast(eye, dir, 120);
        if (hit) expect(quarry.inside(hit.x, hit.z)).toBe(true);
      }
    }
  });

  it('finds nothing for a ray off the map entirely', () => {
    for (const from of [[-20, 30, -20], [WIDTH + 20, 5, 40], [40, -50, WIDTH + 5]]) {
      expect(quarry.raycast(new THREE.Vector3(...from), new THREE.Vector3(0, -1, 0), 200)).toBeNull();
    }
  });

  it('digs and heats nothing off the asteroid, at its corners or past the map', () => {
    for (const [x, z] of [[-5, -5], [0, 0], [WIDTH - 1, WIDTH - 1], [WIDTH + 3, 10], [10, -3], [CENTRE + 86, CENTRE]]) {
      expect(quarry.dig(x, z, 1.8, 2)).toEqual([]);
      expect(() => quarry.heat(x, z, 1.8, 1)).not.toThrow();
    }
  });
});

describe('The robot at the rim', () => {
  let world: ReturnType<typeof CreatePhysics>;
  let entities: Record<string, GraphicEntity>;
  let add: (e: GraphicEntity) => void;
  let player: Player;
  let miner: Miner;
  let camera: THREE.PerspectiveCamera;
  const walk = new THREE.Vector3();

  beforeEach(() => {
    world = CreatePhysics();
    entities = {};
    const registrable = (e: GraphicEntity) => 'registerPhysics' in e;
    add = (e) => {
      entities[e.id] = e;
      if (registrable(e)) (e as unknown as { registerPhysics(w: unknown): void }).registerPhysics(world.world);
    };
    const remove = (e: GraphicEntity) => {
      if (registrable(e)) (e as unknown as { unregisterPhysics(w: unknown): void }).unregisterPhysics(world.world);
      delete entities[e.id];
      e.dispose();
    };
    const canvas = document.createElement('canvas');
    document.body.appendChild(canvas);
    const scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera();
    scene.add(camera);
    const hud = { text() {}, hint() {}, banner() {}, mount() {} };
    const fps = { world: world.world, entities, add, remove, scene, hud, renderer: { domElement: canvas } } as unknown as FPS;
    const seed = { quarry, look: { set() {}, setShadow() {} }, sky: { turn() {} } } as unknown as SeedWorld;
    const sounds = { start() {}, beam() {}, crack() {}, reveal() {}, collect() {}, step() {}, suspend() {}, setMuted() {}, muted: false } as never;
    const input: PlayerInput = { enabled: true, isLocked: () => true, lock() {}, update() {}, wantsJump: () => false, direction: () => walk.clone(), dispose() {} };
    add(quarry);
    player = new Player({ camera, forceTouch: false, ...ROBOT });
    player.inputController.dispose();
    player.inputController = input;
    player.position = new THREE.Vector3(CENTRE, quarry.heightMap[CENTRE][CENTRE] + 7, CENTRE);
    add(player);
    miner = new Miner(fps, camera, player, seed, sounds, { reducedMotion: false, touch: true });
    add(miner);
    step(60); // lands on the landing floor, which is where it would be put back
  });
  afterEach(() => {
    for (const e of Object.values(entities)) if (e !== quarry) (e as GraphicEntity).dispose();
    world.dispose();
  });

  function step(frames: number, each?: () => void) {
    for (let i = 0; i < frames; i++) {
      each?.();
      world.world.stepSimulation(1 / 60, 2, 1 / 60);
      for (const e of Object.values(entities)) e.update(1 / 60, { world: world.world, entities, remove: () => {} } as unknown as FPS);
    }
  }
  const fire = (on: boolean) => Object.assign(miner, { firing: on });
  const distance = () => Math.hypot(player.three.position.x - CENTRE, player.three.position.z - CENTRE);

  it('walks out to the rim firing down past it, and round it, in every direction', () => {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.2;
      player.position = rim(a, 62).setY(rim(a, 62).y + 7.5);
      walk.set(Math.cos(a), 0, Math.sin(a));
      fire(true);
      step(60 * 6, () => {
        const p = player.three.position;
        camera.position.set(p.x, p.y + 6, p.z);
        camera.lookAt(p.x + walk.x * 12, p.y - 8, p.z + walk.z * 12);
      });
      fire(false);
      expect(distance()).toBeGreaterThan(EDGE - 3);
      expect(distance()).toBeLessThan(EDGE + 0.5);
      // Round the rim, outward a little: it stays on it, never put back on the landing floor.
      step(60 * 4, () => {
        const r = Math.atan2(player.three.position.z - CENTRE, player.three.position.x - CENTRE);
        walk.set(-Math.sin(r) + 0.4 * Math.cos(r), 0, Math.cos(r) + 0.4 * Math.sin(r));
      });
      expect(distance()).toBeGreaterThan(EDGE - 6);
      expect(Number.isFinite(player.three.position.y)).toBe(true);
    }
  });

  it('mines a hill, walks into the pit and takes the crystals, keeping its bodies bounded', () => {
    const a = 4.1;
    player.position = rim(a, 20).setY(rim(a, 20).y + 7.5);
    fire(true);
    step(60 * 10, () => {
      const p = player.three.position;
      camera.position.set(p.x, p.y + 6, p.z);
      camera.lookAt(p.x + Math.cos(a) * 14, p.y - 9, p.z + Math.sin(a) * 14);
    });
    fire(false);
    expect(quarry.dug).toBeGreaterThan(100);
    walk.set(Math.cos(a), 0, Math.sin(a));
    step(60 * 8);
    expect(miner.crystals).toBeGreaterThan(0);
    // The robot, the miner, the asteroid, and no more than the caps of thrown blocks and crystals.
    expect(Object.keys(entities).length).toBeLessThanOrEqual(3 + 44 + 80);
    expect(distance()).toBeLessThan(EDGE + 0.5);
  });
});
