import type { FPS } from '../../../src/index';
import type { GraphicEntity } from '../../../src/entity';
import type { PhysicsProvider } from '../../../src/physics';
import { PROTOCOL, RemotePhysics, type RemotePhysicsOptions, type RoomDescription } from '../../../src/physics/remote';

/* What the remote tests share: a socket the test holds the other end of, a room's description,
   and the part of an FPS that drives a provider, without the renderer jsdom cannot make. */

export class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number }) => void;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  close(code = 1000) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code });
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  deliver(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  /** What it was sent of one type, oldest first. */
  of(t: string) {
    return this.sent.filter((message) => message.t === t);
  }
}

export const memory = () => {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
};

// The world messages.json is about: a terrain of 21 columns a side, 10 high, one shared crate,
// two kinds of item, three counters, one action. The names are a game's; the library reads none.
export const description: RoomDescription = {
  protocol: PROTOCOL, version: '0f3a9c21d4e7', tick: 60, snap: 20, grace: 120, name: 'Mine', players: 4, gravity: -10,
  extent: 40, fallBelow: -10, statics: [],
  terrain: { n: 21, heights: Array(21 * 21).fill(10), void: -20 },
  bodies: [{ id: 1, name: 'crate', kind: 'box', size: [1, 1, 1], pos: [20, 0.5, 20], quat: [0, 0, 0, 1], mass: 1, look: 'crate' }],
  player: { radius: 0.5, mass: 2, accel: 22, airControl: 0.3, maxSpeed: 9, jump: 6.5, brake: 4, upright: true, eye: 3, look: 'robot' },
  spawns: [[0, 1, 0], [10, 1, 0], [0, 1, 10], [10, 1, 10]],
  items: [{ kind: 'gold', reach: 1.5 }, { kind: 'diamond', reach: 0.3 }],
  counters: [{ name: 'gold', start: 0, max: 3 }, { name: 'diamonds', start: 0, max: 1e9 }, { name: 'score', start: 0, max: 1e9 }],
  actions: ['fire'],
  game: { dig: { range: 40 } },
};

/** Lets what was awaited inside the library run: its description has arrived after this. */
export const settle = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

/**
 * A `RemotePhysics` for a room that serves `world`, with its socket open and nothing said yet,
 * on a clock the test moves (`clock.t`, in ms).
 */
export async function connect(options: Partial<RemotePhysicsOptions> = {}, world: RoomDescription = description) {
  const clock = { t: 10_000 };
  const fetched: string[] = [];
  const physics = new RemotePhysics({
    url: 'https://room.test',
    now: () => clock.t,
    WebSocket: FakeSocket as unknown as typeof WebSocket,
    fetch: (async (url: string) => {
      fetched.push(url);
      return { ok: true, json: async () => world };
    }) as unknown as typeof fetch,
    ...options,
  });
  await settle();
  const socket = FakeSocket.all[FakeSocket.all.length - 1];
  socket?.open();
  return { physics, socket, clock, fetched };
}

/** A game without a renderer: `add`, `remove` and the frame, as `FPS` does them. */
export function createGame(physics: PhysicsProvider) {
  const entities: Record<string, GraphicEntity> = {};
  const host = { physics, entities, timeStep: 1 / 60, maxSubSteps: 2, maxStepDelta: 0.1 };
  const engine = host as unknown as FPS;
  return {
    engine,
    entities,
    add<T extends GraphicEntity>(entity: T): T {
      physics.add(entity);
      entities[entity.id] = entity;
      return entity;
    },
    remove(entity: GraphicEntity) {
      physics.remove(entity);
      delete entities[entity.id];
      entity.dispose();
    },
    frame(delta = 1 / 60) {
      physics.step(delta, host);
      for (const entity of Object.values(entities)) entity.update(delta, engine);
    },
    dispose() {
      Object.values(entities).forEach((entity) => this.remove(entity));
      physics.dispose();
    },
  };
}
