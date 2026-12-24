import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';

import { FPS, disposeGame } from '../../src/index';
import { Box } from '../../src/object';
import { LocalPhysics, RemotePhysics, UnsupportedPhysicsError } from '../../src/physics';
import messages from '../../src/physics/remote/messages.json';
import { Player } from '../../src/player';
import { MiniRoom } from '../unit/remote/mini-room';
import { FakeSocket, description } from '../unit/remote/room';

/* The `physics` option of a real FPS, renderer and loop included: local by default, a room when
   given its address. The room is tests/unit/remote/mini-room.ts, stepped by a timer. */

const mounted: HTMLElement[] = [];
const cleanups: (() => void)[] = [];
afterEach(() => {
  mounted.forEach((el) => { disposeGame(el); el.remove(); });
  mounted.length = 0;
  cleanups.splice(0).forEach((cleanup) => cleanup());
});

const start = (fps: FPS, player: Player) => {
  const el = fps.start(player);
  document.body.appendChild(el);
  mounted.push(el);
};

// The game both tests play: a floor, a crate dropped on it, a player standing by.
const build = (fps: FPS) => {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
  fps.add(new Box({ mass: 0, width: 40, height: 1, depth: 40, position: { x: 0, y: -0.5, z: 0 } }));
  const crate = new Box({ id: 'crate', position: { x: 0, y: 4, z: -3 } });
  const player = new Player({ camera, radius: 0.5, height: 1, eyeHeight: 0.9, position: { x: 3, y: 0.5, z: 0 }, forceTouch: true });
  fps.add(crate);
  fps.add(player);
  start(fps, player);
  return { camera, crate, player };
};

describe('FPS physics', () => {
  it('is Bullet on the page by default', async () => {
    const fps = new FPS();
    expect(fps.physics).toBeInstanceOf(LocalPhysics);
    expect(fps.world).toBe(fps.physics.world);
    const { crate, camera } = build(fps);
    await expect.poll(() => crate.three.position.y, { timeout: 5000 }).toBeLessThan(0.6);
    expect(camera.position.y).toBeCloseTo(0.9, 1);
  });

  it('is a room when given its address: the same game, drawn from what the room says', async () => {
    const room = new MiniRoom([{ name: 'crate', kind: 'box', size: [1, 1, 1], pos: [0, 4, -3], mass: 1 }], [3, 0.5, 0]);
    const ticker = setInterval(() => room.step(), 1000 / 60);
    cleanups.push(() => { clearInterval(ticker); room.dispose(); });

    const fps = new FPS({ physics: { url: 'https://mini.test', ...room.transport } });
    expect(fps.physics).toBeInstanceOf(RemotePhysics);
    expect(fps.physics.world).toBeUndefined();
    expect(() => fps.world).toThrow(UnsupportedPhysicsError);
    const { crate, camera, player } = build(fps);
    expect(() => fps.registerCollisionCallback(crate, player, () => {})).toThrow(UnsupportedPhysicsError);

    await expect.poll(() => crate.three.position.y, { timeout: 5000 }).toBeLessThan(0.6);
    expect(crate.three.position.y).toBeGreaterThan(0.4);
    expect(camera.position.x).toBeCloseTo(3, 1);
    expect(camera.position.y).toBeCloseTo(0.9, 1);
    expect((fps.physics as RemotePhysics).stats.snapshots).toBeGreaterThan(5);
  });

  it('takes a provider as it is', () => {
    const physics = new LocalPhysics();
    const fps = new FPS({ physics });
    expect(fps.physics).toBe(physics);
    fps.dispose();
  });

  it('keeps the world behind its loading screen until the room has answered', async () => {
    FakeSocket.all = [];
    const fps = new FPS({
      physics: { url: 'https://room.test', WebSocket: FakeSocket as unknown as typeof WebSocket, fetch: (async () => ({ ok: true, json: async () => description })) as unknown as typeof fetch },
    });
    start(fps, new Player({ camera: new THREE.PerspectiveCamera(), forceTouch: true }));
    await new Promise((done) => setTimeout(done, 700));
    expect(fps.paused).toBe(true); // no asset to wait for: only the room
    const socket = FakeSocket.all[0];
    socket.open();
    socket.deliver(messages.server[0]);
    await expect.poll(() => fps.paused, { timeout: 2000 }).toBe(false);

    fps.dispose();
    expect(socket.readyState).toBe(3);
    expect((fps.physics as RemotePhysics).status).toBe('closed');
  });
});
