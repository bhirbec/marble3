import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

import * as bullet from '../../../src/bullet';
import { CharacterEntity } from '../../../src/entity';
import { Box } from '../../../src/object';
import { LocalPhysics, RemotePhysics, type PhysicsProvider } from '../../../src/physics';
import { MiniRoom } from './mini-room';
import { createGame, settle } from './room';

/* One game, written once, simulated on the page or in a room: only the provider differs. */

// The game: a floor, a crate dropped on it, and a character that walks along +x.
const build = (physics: PhysicsProvider) => {
  const game = createGame(physics);
  game.add(new Box({ mass: 0, width: 40, height: 1, depth: 40, position: { x: 0, y: -0.5, z: 0 } }));
  const crate = game.add(new Box({ id: 'crate', position: { x: 0, y: 4, z: -3 } }));
  const walker = game.add(new CharacterEntity({ position: { x: 3, y: 0.5, z: 0 } }));
  walker.controller.setWalkDirection(new THREE.Vector3(1, 0, 0));
  return { game, crate, walker };
};

const FRAME = 1000 / 60;
let room: MiniRoom | undefined;
afterEach(() => {
  room?.dispose();
  room = undefined;
});

describe('the same game', () => {
  it('simulated here: Bullet on the page moves the crate and the character', () => {
    const { game, crate, walker } = build(new LocalPhysics());
    for (let i = 0; i < 120; i++) game.frame();
    expect(crate.three.position.y).toBeCloseTo(0.5, 1);
    expect(walker.three.position.x).toBeGreaterThan(12);
    game.dispose();
  });

  it('simulated in a room: the page draws the same thing and steps nothing', async () => {
    const stepped = vi.spyOn(bullet.btDiscreteDynamicsWorld.prototype, 'stepSimulation');
    room = new MiniRoom([{ name: 'crate', kind: 'box', size: [1, 1, 1], pos: [0, 4, -3], mass: 1 }], [3, 0.5, 0]);
    const clock = { t: 0 };
    const physics = new RemotePhysics({ url: 'https://mini.test', now: () => clock.t, ...room.transport });
    const { game, crate, walker } = build(physics);
    await settle();
    await physics.ready;
    const before = stepped.mock.calls.length;

    let roomSteps = 0;
    for (let i = 0; i < 120; i++) {
      clock.t += FRAME;
      room.step();
      roomSteps++;
      await settle(); // the snapshot crosses
      game.frame();
    }
    expect(stepped.mock.calls.length - before).toBe(roomSteps); // every step was the room's
    expect(physics.world).toBeUndefined();
    expect(crate.three.position.y).toBeCloseTo(0.5, 1);
    expect(crate.three.position.z).toBeCloseTo(-3, 1);
    expect(walker.three.position.x).toBeGreaterThan(12);
    expect(physics.stats.snapshots).toBe(40);
    game.dispose();
    stepped.mockRestore();
  });

  it('two pages of one room each steer their own body and see the other\'s', async () => {
    room = new MiniRoom([], [0, 0.5, 0]);
    const clock = { t: 0 };
    const pages = [];
    for (const x of [1, -1]) {
      const physics = new RemotePhysics({ url: 'https://mini.test', now: () => clock.t, storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, ...room.transport });
      const game = createGame(physics);
      const me = game.add(new CharacterEntity());
      me.controller.setWalkDirection(new THREE.Vector3(x, 0, 0));
      await settle();
      await physics.ready;
      pages.push({ physics, game, me });
    }
    for (let i = 0; i < 90; i++) {
      clock.t += FRAME;
      room.step();
      await settle();
      pages.forEach(({ game }) => game.frame());
    }
    const [a, b] = pages;
    expect(a.me.three.position.x).toBeGreaterThan(5);
    expect(b.me.three.position.x).toBeLessThan(-5);
    // Each page reads the other's body where that page's own player stands.
    const seen = new THREE.Vector3();
    a.physics.bodies.get(b.physics.you)!.read(seen, new THREE.Quaternion());
    expect(seen.x).toBeCloseTo(b.me.three.position.x, 5);
    expect(a.physics.players.get(b.physics.you)).toMatchObject({ you: false });
    pages.forEach(({ game }) => game.dispose());
  });
});
