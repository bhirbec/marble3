import * as THREE from 'three';
import { GraphicEntity, type PhysicEntity } from 'marble3/entity';

import { Controls } from './controls';
import { LocalBall, settle } from './local';
import { RoomSocket, type Status } from './net';
import type { ServerMessage, Solid, WorldDescription } from './protocol';
import { RemoteState } from './remote';
import { buildScene } from './scene';

/* The room's page. By default every moving body is drawn from the server's state (`pose`), and
   the page only sends what the player holds. With `?local` the same world runs on the page's own
   physics, alone. `?debug` adds the numbers and a `__room` handle for the checks. */

const params = new URLSearchParams(location.search);
const local = params.has('local');
const debug = params.has('debug');

const NAMES: Record<string, string> = {
  '#3d8bff': 'Blue', '#ff5d5d': 'Red', '#ffc53d': 'Yellow', '#3ecf8e': 'Green',
  '#b57bff': 'Purple', '#ff8a3d': 'Orange', '#38d6d6': 'Cyan', '#ff6fb5': 'Pink',
};
const INPUT_MS = 33; // at most 30 inputs a second
const HIDDEN_MS = 20_000; // how long a hidden tab keeps its place in the room
const KEEPALIVE_MS = 250; // a held direction is repeated: the server drops one it has not heard for a second

async function describe(): Promise<WorldDescription> {
  for (;;) {
    try {
      const response = await fetch('/world.json', { cache: 'no-store' });
      if (response.ok) return await response.json();
    } catch {
      // the server is restarting
    }
    await new Promise((done) => setTimeout(done, 2000));
  }
}

const world = await describe();
const scene = buildScene(world);
const { fps, camera } = scene;
document.body.appendChild(scene.element);
const controls = new Controls(camera, world.arena);
const hud = fps.hud;

const moving = new Map<number, PhysicEntity>();
const shown = new THREE.Vector3(...world.spawns[0]);
const turn = new THREE.Quaternion();
const held = { x: 0, z: 0 };
let you = 0;
let slot = 0;

const ballAt = (id: number, at: number, state: number[]): Solid => ({
  id,
  kind: 'ball',
  size: [world.player.radius, 0, 0],
  pos: [state[0], state[1], state[2]],
  quat: [state[3], state[4], state[5], state[6]],
  mass: world.player.mass,
  color: world.colors[at],
});

const clearMoving = () => {
  moving.forEach((entity) => fps.remove(entity));
  moving.clear();
};

hud.text(
  'help',
  controls.touch ? 'Stick to roll · drag to look · button to jump' : 'W A S D or arrows to roll · mouse to look · Space to jump · R to reset',
  'bottom',
);

if (local) {
  for (const solid of world.bodies) moving.set(solid.id!, scene.place(solid));
  const spawn = world.spawns[0];
  const player = new LocalBall(fps, scene.place(ballAt(0, 0, [...spawn, 0, 0, 0, 1]), { player: true }), world.player);
  controls.face(-spawn[0], -spawn[2]);
  const reset = () => {
    for (const solid of world.bodies) settle(moving.get(solid.id!)!, new THREE.Vector3(...solid.pos), new THREE.Quaternion(...solid.quat));
  };
  hud.button('reset', 'Reset', reset);
  addEventListener('keydown', (event) => event.code === 'KeyR' && reset());
  hud.text('status', 'Local physics: nobody else is here', 'top');
  fps.add(Object.assign(new GraphicEntity(), {
    update(delta: number) {
      controls.update(delta);
      controls.direction(held);
      player.drive(held.x, held.z, controls.jump(), delta);
      controls.follow(player.ball.position);
    },
  }));
} else {
  const remote = new RemoteState({ tick: world.tick, snap: world.snap, delay: Number(params.get('delay')) || undefined });
  const msPerTick = 1000 / world.tick;
  let players = 0;
  let status: Status = 'connecting';
  let seq = 0;
  let sentAt = 0;
  let sent = { x: 0, z: 0 };
  let acked = 0;
  let snapshots = 0;

  const say = () => {
    const name = NAMES[world.colors[slot]] ?? 'a player';
    const line: Record<Status, string> = {
      connecting: 'Joining the room…',
      open: `You are ${name} · ${players} in the room`,
      full: 'The room is full. Trying again…',
      idle: 'You left the room after a while away. Press a key or tap to come back.',
      lost: 'Connection lost. Reconnecting…',
    };
    hud.text('status', line[status], 'top');
  };

  const onMessage = (message: ServerMessage, now: number) => {
    switch (message.t) {
      case 'welcome': {
        if (message.world !== world.version) return location.reload(); // the server restarted with another world
        clearMoving();
        remote.clear();
        remote.sync(message.k * msPerTick, now);
        const states = new Map(message.b.map((body) => [body[0], body.slice(1)]));
        for (const solid of world.bodies) {
          const state = states.get(solid.id!);
          if (!state) continue;
          remote.add(solid.id!, state, message.k);
          moving.set(solid.id!, scene.place(solid, { pose: remote.source(solid.id!) }));
        }
        for (const player of message.players) {
          const state = states.get(player.id);
          if (!state) continue;
          remote.add(player.id, state, message.k);
          moving.set(player.id, scene.place(ballAt(player.id, player.slot, state), { pose: remote.source(player.id), player: true }));
        }
        you = message.you;
        slot = message.slot;
        players = message.players.length;
        const mine = states.get(you);
        if (mine) controls.face(-mine[0], -mine[2]);
        break;
      }
      case 'add':
        if (remote.has(message.id)) break;
        remote.add(message.id, message.s, message.k);
        moving.set(message.id, scene.place(ballAt(message.id, message.slot, message.s), { pose: remote.source(message.id), player: true }));
        players++;
        break;
      case 'del': {
        const entity = moving.get(message.id);
        if (!entity) break;
        fps.remove(entity);
        moving.delete(message.id);
        remote.remove(message.id);
        players--;
        break;
      }
      case 's':
        if (remote.snapshot(message.n, message.k, message.b, now)) snapshots++;
        acked = message.ack;
        break;
    }
    say();
  };

  const server = params.get('server') ?? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  const socket = new RoomSocket({
    url: server,
    onMessage,
    onStatus(next) {
      status = next;
      say();
    },
  });
  hud.button('reset', 'Reset', () => socket.send({ t: 'reset' }));
  addEventListener('keydown', (event) => {
    socket.wake();
    if (event.code === 'KeyR') socket.send({ t: 'reset' });
  });
  addEventListener('pointerdown', () => socket.wake());
  // A hidden tab's timers slow to one a minute, which the server would take for a dead connection
  // over and over. Leave after a while instead, and come back with the tab.
  let hidden = 0;
  document.addEventListener('visibilitychange', () => {
    clearTimeout(hidden);
    if (document.hidden) hidden = window.setTimeout(() => socket.rest(), HIDDEN_MS);
    else socket.wake();
  });

  // `?debug`: what the checks read, and the time from a key going down to the ball being seen to move.
  const latencies: number[] = [];
  let frames = 0;
  let keyAt = 0;
  let probe: { at: number; from: THREE.Vector3 } | null = null;
  const before = new THREE.Vector3();
  if (debug) {
    addEventListener('keydown', (event) => { if (!event.repeat) keyAt = event.timeStamp; }, true);
    Object.assign(window, {
      __room: {
        socket, remote, latencies, camera,
        get you() { return you; },
        get slot() { return slot; },
        get players() { return players; },
        get status() { return status; },
        get snapshots() { return snapshots; },
        get acked() { return acked; },
        get frames() { return frames; },
        shown: (id: number) => moving.get(id)?.three.position.toArray() ?? null,
        ids: () => [...moving.keys()],
      },
    });
    let last = { at: performance.now(), bytes: 0, snapshots: 0 };
    setInterval(() => {
      const now = performance.now();
      const seconds = (now - last.at) / 1000;
      const rate = (socket.bytesIn - last.bytes) / seconds;
      const median = [...latencies].sort((p, q) => p - q)[latencies.length >> 1];
      hud.text('debug', [
        `${((snapshots - last.snapshots) / seconds).toFixed(1)} snapshots/s · ${(rate / 1024).toFixed(2)} kB/s in`,
        `ping ${socket.rtt.toFixed(0)} ms · drawn ${remote.delay.toFixed(0)} ms back · buffer ${remote.lead(you).toFixed(0)} ms`,
        `input to motion ${median === undefined ? '–' : `${median.toFixed(0)} ms (${latencies.length})`}`,
      ].join('\n'), 'top-left');
      last = { at: now, bytes: socket.bytesIn, snapshots };
    }, 1000);
  }

  fps.add(Object.assign(new GraphicEntity(), {
    update(delta: number) {
      const now = performance.now();
      remote.advance(now);
      controls.update(delta);
      controls.direction(held);
      const jump = controls.jump();
      const changed = Math.abs(held.x - sent.x) > 0.02 || Math.abs(held.z - sent.z) > 0.02;
      const holding = held.x !== 0 || held.z !== 0;
      if (jump || (changed && now - sentAt >= INPUT_MS) || (holding && now - sentAt >= KEEPALIVE_MS)) {
        const x = Math.round(held.x * 1000) / 1000;
        const z = Math.round(held.z * 1000) / 1000;
        if (socket.send(jump ? { t: 'in', seq: ++seq, x, z, jump } : { t: 'in', seq: ++seq, x, z })) {
          sent = { x: held.x, z: held.z };
          sentAt = now;
        }
      }

      before.copy(shown);
      remote.source(you).read(shown, turn);
      controls.follow(shown);
      if (debug) {
        frames++;
        // Armed when a key goes down with the ball at rest; stopped when the ball drawn has moved 3 mm.
        if (keyAt && holding && !probe && before.distanceTo(shown) < 0.0005) probe = { at: keyAt, from: shown.clone() };
        if (!holding) probe = null;
        keyAt = 0;
        if (probe && shown.distanceTo(probe.from) > 0.003) {
          latencies.push(now - probe.at);
          probe = null;
        }
      }
    },
  }));
}
