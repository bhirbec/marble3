import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as bullet from '../../../src/bullet';
import { Collectible } from '../../../src/collectible';
import { CharacterEntity } from '../../../src/entity';
import { Box, Sphere } from '../../../src/object';
import { UnsupportedPhysicsError } from '../../../src/physics';
import examples from '../../../src/physics/remote/messages.json';
import {
  CLOSE_FULL, CLOSE_IDLE, CLOSE_REPLACED, CLOSE_VERSION, PROTOCOL,
  type RemoteBody, type RemoteItem, type RemotePlayer, type ServerMessage, type TerrainChange,
} from '../../../src/physics/remote';
import { Player } from '../../../src/player';
import { VoxelTerrain } from '../../../src/terrain/voxels';
import { FakeSocket, connect, createGame, description, memory, settle } from './room';

/* The protocol's own examples (src/physics/remote/messages.json, which a room's tests are held to
   as well) played into RemotePhysics through a socket the test holds the other end of. */

const server = examples.server as ServerMessage[];
const [welcome, add, , , take, counted, away, back, actOn, terrain, put, actOff, letGo, del, pong, event, restarted, resumed, full] = server;
const ms = (tick: number) => (tick * 1000) / 60;
const state = (id: number, x: number, y = 0.5, z = 0, vx = 0) => [id, x, y, z, 0, 0, 0, 1, vx, 0, 0, 0, 0, 0];

let storage: ReturnType<typeof memory>;
const open = async (options: Parameters<typeof connect>[0] = {}, world = description) => connect({ storage, ...options }, world);

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
  storage = memory();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('starting', () => {
  it('reads the room\'s description, then says hello, and is ready with the room\'s first picture', async () => {
    const { physics, socket, fetched } = await open();
    expect(fetched).toEqual(['https://room.test/world.json']);
    expect(socket.url).toBe('wss://room.test/ws');
    expect(socket.sent[0]).toEqual(examples.client[0]);
    expect(physics.description).toBe(description);

    let ready = false;
    void physics.ready.then(() => (ready = true));
    await settle();
    expect(ready).toBe(false);
    expect(physics.status).toBe('connecting');

    socket.deliver(welcome);
    await settle();
    expect(ready).toBe(true);
    expect(physics.status).toBe('open');
    expect(physics.you).toBe(3);
    physics.dispose();
  });

  it('takes a socket address, a trailing slash or nothing but the page\'s own', async () => {
    for (const url of ['wss://room.test', 'https://room.test/', 'wss://room.test/ws']) {
      const { socket, fetched, physics } = await open({ url });
      expect([fetched[0], socket.url]).toEqual(['https://room.test/world.json', 'wss://room.test/ws']);
      physics.dispose();
    }
    vi.stubGlobal('location', { origin: 'http://localhost:5199' });
    const { socket, fetched, physics } = await open({ url: '' });
    expect([fetched[0], socket.url]).toEqual(['http://localhost:5199/world.json', 'ws://localhost:5199/ws']);
    physics.dispose();
  });

  it('keeps asking a room that is not up yet', async () => {
    let up = false;
    const { physics } = await open({ fetch: (async () => (up ? { ok: true, json: async () => description } : Promise.reject(new Error('refused')))) as unknown as typeof fetch });
    expect(FakeSocket.all).toHaveLength(0);
    up = true;
    await vi.advanceTimersByTimeAsync(2100);
    expect(FakeSocket.all).toHaveLength(1);
    physics.dispose();
  });

  it('refuses a room of another protocol, and says which', async () => {
    const { physics } = await open({}, { ...description, protocol: PROTOCOL + 1 });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(physics.ready).rejects.toThrow(`protocol ${PROTOCOL + 1}`);
    expect(physics.status).toBe('outdated');
    expect(FakeSocket.all).toHaveLength(0);
    errors.mockRestore();
    physics.dispose();
  });
});

describe('the session', () => {
  it('after a welcome says hello with the token it was given: a reload is the same player', async () => {
    const first = await open();
    first.socket.deliver(welcome);
    expect([...storage.items.keys()]).toEqual(['marble3:resume:wss://room.test/ws']);
    first.physics.dispose();

    // The page reloads: another RemotePhysics, the same tab's storage.
    const second = await open();
    expect(second.socket.sent[0]).toEqual(examples.client[1]);
    const synced: boolean[] = [];
    second.physics.on('sync', ({ resumed }) => synced.push(resumed));
    second.socket.deliver(resumed);
    expect(synced).toEqual([true]);
    expect(second.physics.me).toMatchObject({ id: 3, slot: 1, you: true });
    second.physics.dispose();
  });

  it('comes back by itself when the connection drops, as the same player, into the world as it is now', async () => {
    const { physics, socket } = await open();
    const statuses: string[] = [];
    physics.on('status', (status) => statuses.push(status));
    socket.deliver(welcome);
    const gone: number[] = [];
    const cuts: TerrainChange[] = [];
    physics.on('itemGone', (item) => gone.push(item.id));
    physics.on('terrain', (change) => cuts.push(change));
    cuts.length = 0;

    socket.close(1006);
    expect(physics.status).toBe('lost');
    await vi.advanceTimersByTimeAsync(600);
    const second = FakeSocket.all[1];
    second.open();
    expect(second.sent[0]).toEqual(examples.client[1]);
    // While it was away item 2 was taken and a column cut again: only the difference is announced.
    second.deliver(resumed);
    expect(statuses).toEqual(['connecting', 'open', 'lost', 'connecting', 'open']);
    expect(gone).toEqual([2, 3, 5]);
    expect([...physics.items.keys()]).toEqual([9, 10, 11, 12]);
    expect(cuts).toEqual([{ columns: [[220, 6], [221, 10]] }]);
    expect(physics.bodies.size).toBe(3); // the same bodies, kept: nothing is drawn twice
    physics.dispose();
  });

  it('stays out, and forgets its token, once its player went on from another connection', async () => {
    const { physics, socket } = await open();
    socket.deliver(welcome);
    socket.close(CLOSE_REPLACED);
    expect(physics.status).toBe('replaced');
    expect(storage.items.size).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    physics.dispose();
  });

  it('waits for a place in a full room, and for its player in an idle one', async () => {
    const { physics, socket } = await open();
    socket.deliver(full);
    socket.close(CLOSE_FULL);
    expect(physics.status).toBe('full');
    await vi.advanceTimersByTimeAsync(5100);
    const second = FakeSocket.all[1];
    second.open();
    second.deliver(welcome);
    second.close(CLOSE_IDLE);
    expect(physics.status).toBe('idle');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all).toHaveLength(2);
    physics.steer({ x: 1, z: 0, jump: false }); // the player is back: so is the connection
    expect(FakeSocket.all).toHaveLength(3);
    physics.dispose();
  });

  it('is outdated when the room runs another world or protocol than the page was built for', async () => {
    const errors: Error[] = [];
    const first = await open();
    first.physics.on('error', (error) => errors.push(error));
    first.socket.deliver({ ...welcome, world: 'another world' });
    expect(first.physics.status).toBe('outdated');
    expect(first.physics.you).toBe(0);
    expect(errors).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all).toHaveLength(1); // it does not knock again

    const second = await open();
    second.physics.on('error', () => {});
    second.socket.close(CLOSE_VERSION);
    expect(second.physics.status).toBe('outdated');
    first.physics.dispose();
    second.physics.dispose();
  });

  it('reloads such a page when asked to, once', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { reload, origin: 'https://room.test' });
    vi.stubGlobal('sessionStorage', memory());
    for (let i = 0; i < 2; i++) {
      const { physics, socket } = await open({ reloadOutdated: true });
      physics.on('error', () => {});
      socket.deliver({ ...welcome, world: 'another world' });
      physics.dispose();
    }
    expect(reload).toHaveBeenCalledTimes(1); // the second, seconds later, would be a loop
  });
});

describe('the room, from its messages', () => {
  it('has an example of every message to play', () => {
    expect(examples.version).toBe(PROTOCOL);
    expect(server.map((message) => message.t)).toEqual(['welcome', 'add', 's', 's', 'take', 'p', 'p', 'p', 'p', 'terrain', 'put', 'p', 'take', 'del', 'pong', 'e', 'welcome', 'welcome', 'full']);
  });

  it('knows who is here, what exists and what lies about, by the room\'s own names', async () => {
    const { physics, socket } = await open();
    const seen = { bodies: [] as RemoteBody[], items: [] as [RemoteItem, boolean][], players: [] as RemotePlayer[] };
    physics.on('body', (body) => seen.bodies.push(body));
    physics.on('item', (item, isPut) => seen.items.push([item, isPut]));
    physics.on('player', (player) => seen.players.push({ ...player }));
    socket.deliver(welcome);

    expect(seen.bodies.map((body) => [body.id, body.key, body.look, !!body.player])).toEqual([[1, 'crate', 'crate', false], [2, '2', 'robot', true], [3, '3', 'robot', true]]);
    expect(seen.items.map(([item, isPut]) => [item.id, item.kind, item.reach, isPut])).toEqual([[2, 'gold', 1.5, false], [3, 'gold', 1.5, false], [5, 'diamond', 0.3, false]]);
    expect(seen.players).toEqual([
      { id: 2, slot: 0, you: false, away: false, counters: { gold: 2, diamonds: 0, score: 20 }, actions: ['fire'] },
      { id: 3, slot: 1, you: true, away: false, counters: { gold: 0, diamonds: 0, score: 0 }, actions: [] },
    ]);
    expect(physics.top(-10.5 + 10, -10.5 + 10)).toBe(8); // column 220, which the welcome says was cut
    expect(physics.top(500, 0)).toBe(-20);

    // Whoever asks later is told of what is already there.
    const late: number[] = [];
    physics.on('body', (body) => late.push(body.id));
    expect(late).toEqual([1, 2, 3]);
    physics.dispose();
  });

  it('follows players, counters, actions, items, the terrain and the game\'s own events', async () => {
    const { physics, socket } = await open();
    socket.deliver(welcome);
    const log: unknown[] = [];
    physics.on('playerGone', (player) => log.push(['playerGone', player.id]));
    physics.on('bodyGone', (body) => log.push(['bodyGone', body.id]));
    physics.on('itemGone', (item, by) => log.push(['itemGone', item.id, by?.id]));
    physics.on('event', (name, data) => log.push(['event', name, data]));
    const cuts: TerrainChange[] = [];
    physics.on('terrain', (change) => cuts.push(change));
    cuts.length = 0;

    socket.deliver(add);
    expect(physics.players.get(4)).toMatchObject({ slot: 2, you: false });
    expect(physics.bodies.get(4)!.player).toBe(physics.players.get(4));
    socket.deliver(take);
    socket.deliver(counted);
    expect(physics.me!.counters).toEqual({ gold: 0, diamonds: 1, score: 50 });
    socket.deliver(away);
    expect(physics.players.get(2)!.away).toBe(true);
    socket.deliver(back);
    expect(physics.players.get(2)!.away).toBe(false);
    socket.deliver(actOn);
    expect(physics.me!.actions).toEqual(['fire']);
    socket.deliver(terrain);
    expect(cuts).toEqual([{ columns: [[220, 7], [199, 9], [241, 9]], by: physics.me, at: [0.4, 9.2, 0.6] }]);
    expect(physics.heights[199]).toBe(9);
    socket.deliver(put);
    expect([...physics.items.keys()]).toEqual([2, 3, 6, 7]);
    socket.deliver(actOff);
    expect(physics.me!.actions).toEqual([]);
    socket.deliver(letGo);
    socket.deliver(del);
    socket.deliver(pong);
    socket.deliver(event);
    expect(log).toEqual([['itemGone', 5, 3], ['itemGone', 3, undefined], ['bodyGone', 4], ['playerGone', 4], ['event', 'round', { restart: 15 }]]);

    // The room starts its world again: the same players, everything else as it was built.
    const synced: boolean[] = [];
    physics.on('sync', ({ resumed: again }) => synced.push(again));
    socket.deliver(restarted);
    expect(synced).toEqual([false]);
    expect(physics.me!.counters).toEqual({ gold: 0, diamonds: 0, score: 0 });
    expect(physics.heights.every((top) => top === 10)).toBe(true);
    expect([...physics.items.keys()]).toEqual([8, 9, 10, 11, 12]);
    // A welcome may carry the game's events for whoever arrives in the middle of something.
    socket.deliver(resumed);
    expect(log[log.length - 1]).toEqual(['event', 'round', { restart: 4.5 }]);
    physics.dispose();
  });

  it('stops telling a handler that was taken off', async () => {
    const { physics, socket } = await open();
    const seen: number[] = [];
    const off = physics.on('body', (body) => seen.push(body.id));
    socket.deliver(welcome);
    off();
    socket.deliver(add);
    expect(seen).toEqual([1, 2, 3]);
    physics.dispose();
  });
});

describe('entities', () => {
  it('draws an entity whose id is a body\'s key where the room has that body, between its snapshots', async () => {
    const { physics, socket, clock } = await open();
    const game = createGame(physics);
    const crate = game.add(new Box({ id: 'crate' })); // added before the room has said anything
    game.frame();
    expect(crate.three.position.toArray()).toEqual([0, 0, 0]);

    clock.t = ms(600);
    socket.deliver(welcome);
    game.frame();
    expect(crate.three.position.toArray()).toEqual([20, 0.5, 20]);

    // Snapshots every 3 ticks carry it along x; the frame drawn 100 ms back is between two of them.
    for (let n = 1; n <= 6; n++) {
      clock.t = ms(600 + n * 3);
      socket.deliver({ t: 's', n, k: 600 + n * 3, ack: 0, b: [state(1, 20 + n, 0.5, 20)] });
    }
    clock.t = ms(618) + 25;
    game.frame();
    expect(crate.three.position.x).toBeCloseTo(24.5, 5);
    expect(crate.position.x).toBeCloseTo(24.5, 5);
    expect(physics.stats).toMatchObject({ snapshots: 6, stale: 0, delay: 100 });

    // One that arrives late or twice changes nothing.
    socket.deliver({ t: 's', n: 6, k: 618, ack: 0, b: [state(1, 99)] });
    socket.deliver({ t: 's', n: 2, k: 606, ack: 0, b: [state(1, 99)] });
    game.frame();
    expect(crate.three.position.x).toBeCloseTo(24.5, 5);
    expect(physics.stats.stale).toBe(2);
    game.dispose();
  });

  it('simulates nothing on the page: no world, and no body ever enters one', async () => {
    const added = vi.spyOn(bullet.btDiscreteDynamicsWorld.prototype, 'addRigidBody');
    const stepped = vi.spyOn(bullet.btDiscreteDynamicsWorld.prototype, 'stepSimulation');
    const { physics, socket } = await open();
    socket.deliver(welcome);
    const game = createGame(physics);
    const crate = game.add(new Box({ id: 'crate', position: { x: 1, y: 30, z: 1 } }));
    const terrain = game.add(new VoxelTerrain(8));
    terrain.generate();
    game.add(new Box({ mass: 0, width: 50, depth: 50 })); // scenery
    for (let i = 0; i < 30; i++) game.frame();

    expect(physics.authority).toBe('remote');
    expect(physics.world).toBeUndefined();
    expect(added).not.toHaveBeenCalled();
    expect(stepped).not.toHaveBeenCalled();
    expect(crate.three.position.toArray()).toEqual([20, 0.5, 20]); // where the room has it, not fallen from y 30
    game.dispose();
    added.mockRestore();
    stepped.mockRestore();
  });

  it('lets go of an entity that is removed, and stops drawing a body that left', async () => {
    const { physics, socket } = await open();
    socket.deliver(welcome);
    socket.deliver(add);
    const game = createGame(physics);
    const crate = game.add(new Box({ id: 'crate' }));
    const other = game.add(new Sphere({ id: physics.bodies.get(4)!.key, radius: 0.5 }));
    game.frame();
    expect(other.three.position.toArray()).toEqual([0, 1, 10]);
    expect(crate.pose).toBeDefined();

    socket.deliver(del);
    game.frame();
    expect(other.three.position.toArray()).toEqual([0, 1, 10]); // left where it was last seen, for the page to remove
    game.remove(other);
    expect(game.entities[other.id]).toBeUndefined();
    game.dispose();
  });

  it('refuses a dynamic body the room does not have, at once or when the room has said what it has', async () => {
    const { physics, socket } = await open();
    const game = createGame(physics);
    const early = game.add(new Box({ id: 'ghost' }));
    const errors: Error[] = [];
    physics.on('error', (error) => errors.push(error));
    socket.deliver(welcome);
    expect(errors.map((error) => error.message)).toEqual([expect.stringContaining("the room has no body 'ghost'")]);
    expect(early.pose).toBeUndefined();

    const late = new Box();
    expect(() => game.add(late)).toThrow(UnsupportedPhysicsError);
    expect(game.entities[late.id]).toBeUndefined();
    late.dispose();
    game.dispose();
  });

  it('says so when asked for what only a local world has', async () => {
    const { physics, socket } = await open();
    socket.deliver(welcome);
    const game = createGame(physics);
    const crate = game.add(new Box({ id: 'crate' }));
    const from = new THREE.Vector3();
    expect(() => physics.raycast(from, from)).toThrow(/raycast: this world is simulated in a room/);
    expect(() => physics.onContact()).toThrow(UnsupportedPhysicsError);
    expect(() => (crate.position = new THREE.Vector3(1, 2, 3))).toThrow(/placed by its pose source/);
    expect(() => physics.hold('teleport')).toThrow(/no action 'teleport' \(it has: fire\)/);
    const gem = new Collectible({ item: 'gem' });
    expect(() => gem.enablePickup(game.engine, {} as Player, () => {})).toThrow(/decided where the world is simulated/);
    gem.dispose();
    game.dispose();
  });
});

describe('the player', () => {
  const walker = async () => {
    const opened = await open();
    const game = createGame(opened.physics);
    const robot = game.add(new CharacterEntity());
    opened.socket.deliver(welcome);
    return { ...opened, game, robot, inputs: () => opened.socket.of('in') };
  };

  it('a character is this page\'s own body: it stands where the room has it', async () => {
    const { physics, socket, clock, game, robot } = await walker();
    clock.t = ms(600);
    socket.deliver({ ...welcome, k: 600 });
    game.frame();
    expect(robot.three.position.toArray()).toEqual([10, 1, 0]); // body 3, this connection's
    for (let n = 1; n <= 4; n++) {
      clock.t = ms(600 + n * 3);
      socket.deliver({ t: 's', n, k: 600 + n * 3, ack: n, b: [state(3, 10 + n / 10, 1)] });
    }
    clock.t = ms(612) + 25;
    game.frame();
    expect(robot.three.position.x).toBeCloseTo(10.25, 5);
    expect(robot.three.quaternion.toArray()).toEqual([0, 0, 0, 1]); // its turn is the page's own to draw
    expect(physics.stats.acked).toBe(4);
    game.dispose();
  });

  it('sends what its controller holds, never a position: the room moves the body', async () => {
    const { clock, game, robot, inputs } = await walker();
    robot.controller.setWalkDirection(new THREE.Vector3(1, 0, 0));
    robot.aim = new THREE.Vector3(1, 0, 0);
    clock.t += 50;
    game.frame();
    expect(inputs()).toEqual([{ t: 'in', seq: 1, x: 1, z: 0, yaw: 1.571, pitch: 0 }]);
    expect(Object.keys(inputs()[0]).sort()).toEqual(['pitch', 'seq', 't', 'x', 'yaw', 'z']);

    // Held without change, it is only repeated for the room's sake, four times a second.
    for (let i = 0; i < 30; i++) {
      clock.t += 16;
      game.frame();
    }
    expect(inputs()).toHaveLength(2);
    expect(robot.three.position.toArray()).toEqual([10, 1, 0]); // nothing here moved it
    game.dispose();
  });

  it('sends a change at most 30 times a second, a jump or an action at once', async () => {
    const { physics, clock, game, robot, inputs } = await walker();
    for (let i = 1; i <= 60; i++) {
      clock.t += 1000 / 60;
      robot.controller.setWalkDirection(new THREE.Vector3(Math.cos(i / 10), 0, Math.sin(i / 10)));
      game.frame();
    }
    expect(inputs().length).toBeGreaterThan(25);
    expect(inputs().length).toBeLessThanOrEqual(31);

    let before = inputs().length;
    robot.controller.jump();
    clock.t += 1;
    game.frame();
    expect(inputs()[before]).toMatchObject({ jump: true });
    // Space held down asks every frame: the room hears of it 30 times a second, not 60.
    for (let i = 0; i < 60; i++) {
      robot.controller.jump();
      clock.t += 1000 / 60;
      game.frame();
    }
    const held = inputs().slice(before + 1);
    expect(held.every((input) => input.jump)).toBe(true);
    expect(held.length).toBeGreaterThan(25);
    expect(held.length).toBeLessThanOrEqual(31);
    clock.t += 100;
    game.frame();
    before = inputs().length - 1;

    physics.hold('fire');
    clock.t += 1;
    game.frame();
    expect(inputs()[before + 1]).toMatchObject({ act: 1 });
    expect(inputs()[before + 1]).not.toHaveProperty('jump'); // asked once, sent once
    physics.hold('fire', false);
    clock.t += 1;
    game.frame();
    expect(inputs()[before + 2]).not.toHaveProperty('act');
    expect(inputs().map((input) => input.seq)).toEqual(inputs().map((_, i) => i + 1));
    game.dispose();
  });

  it('steers one body only: a second character is refused', async () => {
    const { game } = await walker();
    const second = new CharacterEntity();
    expect(() => game.add(second)).toThrow(/a page steers one character, its own/);
    second.dispose();
    game.dispose();
  });

  it('a Player sees from the body the room moves, and says where it looks', async () => {
    const { physics, socket, clock } = await open();
    const game = createGame(physics);
    const camera = new THREE.PerspectiveCamera();
    const { radius, eye } = description.player;
    const player = game.add(new Player({ camera, radius, height: 2 * radius, eyeHeight: eye, forceTouch: true }));
    socket.deliver(welcome);
    camera.rotation.set(0.25, Math.PI / 2, 0, 'YXZ'); // looking along -x, a little up
    clock.t += 50;
    game.frame();
    expect(camera.position.toArray()).toEqual([10, 1 - radius + eye, 0]);
    expect(socket.of('in')[0]).toMatchObject({ x: 0, z: 0, yaw: -1.571, pitch: 0.25 });
    // No fall recovery of its own: a body far below its start is the room's to put back.
    socket.deliver({ t: 's', n: 1, k: 700, ack: 1, b: [state(3, 10, -500)] });
    clock.t += 5000;
    game.frame();
    expect(player.three.position.y).toBe(-500);
    game.dispose();
  });

  it('a page without a character can steer its body itself', async () => {
    const { physics, socket, clock } = await open();
    socket.deliver(welcome);
    clock.t += 50;
    physics.steer({ x: 0, z: -1, jump: true });
    expect(socket.of('in')).toEqual([{ t: 'in', seq: 1, x: 0, z: -1, jump: true }]);
    physics.dispose();
  });
});

describe('leaving', () => {
  it('closes the socket for good and lets go of everything', async () => {
    const { physics, socket } = await open();
    socket.deliver(welcome);
    const game = createGame(physics);
    const crate = game.add(new Box({ id: 'crate' }));
    const robot = game.add(new CharacterEntity());
    const heard: string[] = [];
    physics.on('status', (status) => heard.push(status));
    const listeners = vi.spyOn(document, 'removeEventListener');

    physics.dispose();
    expect(socket.readyState).toBe(3);
    expect(physics.status).toBe('closed');
    expect(heard).toEqual(['open', 'closed']);
    expect(listeners).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    expect([crate.pose, robot.pose]).toEqual([undefined, undefined]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all).toHaveLength(1); // no reconnection
    socket.deliver(add); // a message still on its way is ignored
    expect(physics.players.has(4)).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    physics.dispose(); // twice is once
    crate.dispose();
    robot.dispose();
  });

  it('fails `ready` when disposed before the room answered', async () => {
    const { physics } = await open();
    physics.dispose();
    await expect(physics.ready).rejects.toThrow(/disposed before the room answered/);
  });

  it('leaves a hidden tab\'s place after a while and takes it back with the tab', async () => {
    const { physics, socket } = await open();
    socket.deliver(welcome);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(21_000);
    expect(physics.status).toBe('idle');
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(FakeSocket.all).toHaveLength(2);
    hidden.mockRestore();
    physics.dispose();
  });
});

