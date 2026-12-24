import type * as THREE from 'three';

import type { CharacterIntent, CharacterLink } from '../../entity/character';
import type { GraphicEntity } from '../../entity/graphic';
import type { PoseSource } from '../../entity/physic';
import { UnsupportedPhysicsError, type PhysicsProvider } from '../provider';
import type { RayHit } from '../world';
import { PROTOCOL, type ColumnEntry, type ItemEntry, type Quat, type RoomDescription, type ServerMessage, type Vec3 } from './protocol';
import { RoomSocket, type RoomStatus, type TokenStorage } from './socket';
import { Timeline } from './timeline';

/* RemotePhysics: a game's physics when a room simulates its world.

     room (Bullet, 60 steps/s) ──snapshots, 20/s──▶ RoomSocket ──▶ Timeline ──▶ entity.update()
                               ──lifecycle──────▶ bodies, players, items, terrain ──▶ on(…)
     Player input ──▶ CharacterEntity.update() ──▶ steer() ──"in", ≤30/s──▶ room

   It owns the connection and its reconnection, the session a reload comes back to, the room's
   state kept up to date, and the replay of the bodies' poses a little in the past (timeline.ts).
   It runs no simulation: the page has no Bullet world, and what a touch, a fall or an action does
   is decided by the room and arrives as state. It knows no game: counters, actions, looks, item
   kinds and events are the room's words, passed on as they come (protocol.ts). */

export * from './protocol';
export { RoomSocket, type RoomSocketOptions, type RoomStatus, type TokenStorage } from './socket';
export { Timeline, MAX_DELAY_MS, type TimelineOptions } from './timeline';

export interface RemotePhysicsOptions {
  /**
   * The room's address, `https://…` or `wss://…`: its description is read from `<url>/world.json`
   * and its socket opened at `<url>/ws`. `''` is the address this page was served from.
   */
  url: string;
  /**
   * How far in the past the room is drawn, in ms, between 0 and 500. Default: two snapshot
   * intervals (100 ms at 20 snapshots a second), so one late or lost snapshot is not seen. Lower
   * shows what the player did sooner and stutters when a snapshot is late; it removes no network delay.
   */
  delay?: number;
  /** Where the token that makes a reload the same player is kept. Default: the tab's sessionStorage. */
  storage?: TokenStorage;
  /** Reloads the page, once, when the room turns out to run another world or protocol than the page was built for. Default false: the status stays `'outdated'`. */
  reloadOutdated?: boolean;
  /** Used instead of the browser's, by tests and other runtimes. */
  fetch?: typeof fetch;
  WebSocket?: typeof WebSocket;
  /** The clock, in ms. Default `performance.now`. */
  now?: () => number;
}

/** Someone with a place in the room. */
export interface RemotePlayer {
  /** Its body's id. */
  id: number;
  slot: number;
  /** This page's own player. */
  you: boolean;
  /** Disconnected, its place kept for the room's grace period. */
  away: boolean;
  /** What the room counts for it, by the names the room's game gave. */
  counters: Record<string, number>;
  /** The actions it holds, by the room's names. */
  actions: string[];
}

/** A body the room simulates. It is a `PoseSource`: `read()` gives where to draw it this frame. */
export interface RemoteBody extends PoseSource {
  id: number;
  /** What an entity's `id` must be for `FPS.add()` to draw it as this body: its `name` in the room's world, else its number. */
  key: string;
  kind: 'box' | 'ball';
  /** A box's width, height and depth; a ball's radius first. */
  size: Vec3;
  mass: number;
  /** The room's game's word for what it looks like. */
  look?: string;
  /** Where it was when this page learned of it. */
  position: Vec3;
  quaternion: Quat;
  /** Set on a player's body. */
  player?: RemotePlayer;
}

/** Something without a body that the room keeps on its terrain at (`x`, `z`), for players to touch. */
export interface RemoteItem {
  id: number;
  kind: string;
  x: number;
  z: number;
  reach: number;
}

/** Columns of the terrain that changed: each `[index, top]`, the index into `RemotePhysics.heights`. */
export interface TerrainChange {
  columns: ColumnEntry[];
  /** The player whose action did it and where; missing when the page is only catching up. */
  by?: RemotePlayer;
  at?: Vec3;
}

export interface RemotePhysicsEvents {
  status(status: RoomStatus): void;
  /** The room's whole picture arrived: on joining, on coming back after a reload or a lost connection, and when the room starts its world again. */
  sync(info: { resumed: boolean }): void;
  /** A body is in the world: draw it. */
  body(body: RemoteBody): void;
  /** A body left the world for good. */
  bodyGone(body: RemoteBody): void;
  /** A player is here, or its counters, its actions or whether it is away changed. */
  player(player: RemotePlayer): void;
  playerGone(player: RemotePlayer): void;
  /** An item is there. `put` when it has just appeared, false when the page is catching up. */
  item(item: RemoteItem, put: boolean): void;
  /** An item is gone. `by` is who took it; missing when nobody did, or before this page arrived. */
  itemGone(item: RemoteItem, by?: RemotePlayer): void;
  /** The terrain changed: redraw those columns. */
  terrain(change: TerrainChange): void;
  /** An event of the room's game, by its own name, with whatever it sent: check `data` before using it. */
  event(name: string, data: unknown): void;
  /** Something the page asked for cannot be done, or the room cannot be used. */
  error(error: Error): void;
}

const INPUT_MS = 33; // at most 30 inputs a second
const KEEPALIVE_MS = 250; // a held direction is repeated: a room drops one it has not heard for a second
const HIDDEN_MS = 20_000; // how long a hidden tab keeps its connection
const DESCRIBE_RETRY_MS = 2000;
const RELOADED = 'marble3:reloaded';

type Bindable = GraphicEntity & { body?: unknown; mass?: number; pose?: PoseSource; controller?: unknown };

/**
 * The physics of a game whose world a room simulates: `new FPS({ physics: 'https://room.example' })`
 * makes one. The room runs Bullet and the game's rules; this draws its bodies, smoothly, and sends
 * it what the player holds. Entities are added as ever:
 *
 * - a `Player` (any `CharacterEntity`) is this connection's own body: its walk direction, jumps
 *   and look go to the room, and it stands where the room has it;
 * - a `PhysicEntity` whose `id` is a body's `key` is drawn where the room has that body;
 * - a static one (`mass: 0`) and anything without a body is scenery;
 * - any other dynamic body is refused: the room's world is the one it was started with.
 *
 * What else the room says is in `bodies`, `players`, `items`, `heights` and the `on()` events.
 * Nothing is simulated here, so there is no `world`: `raycast()`, `onContact()` and `FPS.world`
 * throw an `UnsupportedPhysicsError`.
 */
export class RemotePhysics implements PhysicsProvider {
  readonly authority = 'remote';
  readonly world = undefined;
  readonly ready: Promise<void>;
  /** What the room is, once it has said: `ready` resolves after it. */
  description?: RoomDescription;
  status: RoomStatus = 'connecting';
  /** Every body that moves, by id: the world's own and the players'. */
  readonly bodies = new Map<number, RemoteBody>();
  /** Everyone with a place in the room, by body id. */
  readonly players = new Map<number, RemotePlayer>();
  readonly items = new Map<number, RemoteItem>();
  /** The tops of the terrain's columns as they are now, indexed as `description.terrain.heights`. */
  heights: number[] = [];
  /** This page's body id; 0 until the room has welcomed it. */
  you = 0;

  private options: RemotePhysicsOptions;
  private now: () => number;
  private socket?: RoomSocket;
  private timeline?: Timeline;
  private msPerTick = 0;
  private byKey = new Map<string, RemoteBody>();
  private names = new Map<number, string>();
  private bound = new Map<string, Bindable>();
  private own?: Bindable;
  private synced = false;
  private disposed = false;
  private settle!: { resolve(): void; reject(error: Error): void };
  private listeners: { [K in keyof RemotePhysicsEvents]: RemotePhysicsEvents[K][] } = {
    status: [], sync: [], body: [], bodyGone: [], player: [], playerGone: [], item: [], itemGone: [], terrain: [], event: [], error: [],
  };
  private held = new Set<string>();
  private intent = { x: 0, z: 0, jump: false, yaw: undefined as number | undefined, pitch: undefined as number | undefined };
  private sent = { x: 0, z: 0, yaw: 0, pitch: 0, act: 0 };
  private sentAt = 0;
  private jumpAt = -Infinity;
  private seq = 0;
  private snapshots = 0;
  private acked = 0;
  private hiddenTimer?: ReturnType<typeof setTimeout>;
  private retryTimer?: ReturnType<typeof setTimeout>;
  // This connection's body as its character entity sees it.
  private ownLink: CharacterLink = {
    read: (position, quaternion) => this.timeline?.read(this.you, position, quaternion) ?? false,
    steer: (intent) => this.steer(intent),
  };

  constructor(options: RemotePhysicsOptions | string) {
    this.options = typeof options === 'string' ? { url: options } : options;
    this.now = this.options.now ?? (() => performance.now());
    this.ready = new Promise((resolve, reject) => (this.settle = { resolve, reject }));
    // A game that never awaits `ready` hears of a failure through `error`, not an unhandled rejection.
    this.ready.catch(() => {});
    const base = (this.options.url || location.origin).replace(/\/(ws)?$/, '');
    void this.connect(base.replace(/^ws/, 'http'), `${base.replace(/^http/, 'ws')}/ws`);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** This page's own player, once welcomed. */
  get me(): RemotePlayer | undefined {
    return this.players.get(this.you);
  }

  /** For measurements: the connection's counters and the replay's clock. Times in ms. */
  get stats() {
    const { socket, timeline } = this;
    return {
      rtt: socket?.rtt ?? 0,
      bytesIn: socket?.bytesIn ?? 0,
      bytesOut: socket?.bytesOut ?? 0,
      messagesIn: socket?.messagesIn ?? 0,
      /** Snapshots applied, and refused as late or repeated. */
      snapshots: this.snapshots,
      stale: timeline?.stale ?? 0,
      /** Inputs sent, and the last one the room says it applied. */
      inputs: this.seq,
      acked: this.acked,
      /** How far in the past the room is drawn, and how far ahead of that its newest state of this page's body is. */
      delay: timeline?.delay ?? 0,
      lead: timeline?.lead(this.you) ?? 0,
    };
  }

  /**
   * Calls `handler` on every such event from now on, and first for what is already there: the
   * bodies, items and players the room has, its status, the terrain's changes. Returns a function
   * that stops it.
   */
  on<K extends keyof RemotePhysicsEvents>(event: K, handler: RemotePhysicsEvents[K]): () => void {
    const list = this.listeners[event] as RemotePhysicsEvents[K][];
    list.push(handler);
    const replay: { [E in keyof RemotePhysicsEvents]?: () => void } = {
      status: () => (handler as RemotePhysicsEvents['status'])(this.status),
      body: () => this.bodies.forEach((body) => (handler as RemotePhysicsEvents['body'])(body)),
      item: () => this.items.forEach((item) => (handler as RemotePhysicsEvents['item'])(item, false)),
      player: () => this.players.forEach((player) => (handler as RemotePhysicsEvents['player'])(player)),
      terrain: () => {
        const columns = this.changedSince(this.description?.terrain?.heights ?? []);
        if (columns.length) (handler as RemotePhysicsEvents['terrain'])({ columns });
      },
    };
    replay[event]?.();
    return () => void list.splice(list.indexOf(handler), 1);
  }

  /** The top of the terrain under a point, as it is now; the terrain's `void` beside it. */
  top(x: number, z: number): number {
    const terrain = this.description?.terrain;
    if (!terrain) return 0;
    const [cx, cz] = [Math.floor(x + terrain.n / 2), Math.floor(z + terrain.n / 2)];
    return cx < 0 || cz < 0 || cx >= terrain.n || cz >= terrain.n ? terrain.void : this.heights[cz * terrain.n + cx];
  }

  /**
   * Holds or releases one of the room's actions (`description.actions`): the room is told at
   * once, and decides what the action does. Throws for an action the room does not have.
   */
  hold(action: string, on = true) {
    const known = this.description?.actions;
    if (known && !known.includes(action)) {
      throw new UnsupportedPhysicsError('RemotePhysics.hold', `the room has no action '${action}' (it has: ${known.join(', ') || 'none'})`);
    }
    if (on) this.held.add(action);
    else this.held.delete(action);
  }

  /**
   * What this page's player holds this frame. A `CharacterEntity` added to the game calls it from
   * its `update()`; a page without one calls it itself, every frame. It sends when something
   * changes, at most 30 times a second; a jump or an action is not kept waiting for its turn.
   */
  steer({ x, z, jump, aim }: CharacterIntent) {
    Object.assign(this.intent, { x, z, jump: this.intent.jump || jump });
    if (aim) {
      const length = Math.hypot(aim.x, aim.y, aim.z) || 1;
      this.intent.yaw = Math.atan2(aim.x, aim.z);
      this.intent.pitch = Math.asin(Math.min(1, Math.max(-1, aim.y / length)));
    }
    this.flush();
  }

  add(entity: GraphicEntity) {
    const e = entity as Bindable;
    // Scenery, terrain, cursors: nothing of the room's. And an entity whose author gave it a source keeps it.
    if (!e.body || e.pose) return;
    if (e.controller) {
      if (this.own && this.own !== e) {
        throw new UnsupportedPhysicsError('RemotePhysics.add', 'a page steers one character, its own: draw the other players from the `body` events');
      }
      this.own = e;
      e.pose = this.ownLink;
      return;
    }
    const key = entity.id;
    if (this.synced && !this.byKey.has(key)) {
      if ((e.mass ?? 0) > 0) throw this.strayBody(key);
      return;
    }
    e.pose = { read: (position, quaternion) => this.byKey.get(key)?.read(position, quaternion) ?? false };
    this.bound.set(key, e);
  }

  remove(entity: GraphicEntity) {
    const e = entity as Bindable;
    if (this.own === e) this.own = undefined;
    else if (this.bound.get(entity.id) !== e) return;
    this.bound.delete(entity.id);
    e.pose = undefined;
  }

  /** Moves the moment drawn to now: every body read this frame is read at that one moment. */
  step() {
    this.timeline?.advance(this.now());
    this.flush();
  }

  raycast(_start: THREE.Vector3, _end: THREE.Vector3): RayHit | null {
    throw new UnsupportedPhysicsError('raycast', 'this world is simulated in a room, and the page holds no collision geometry to cast a ray into. Cast it against what the page draws, or make it an action the room resolves');
  }

  onContact(): void {
    throw new UnsupportedPhysicsError('onContact', 'contacts happen in the room, which applies its own rules to them and reports the result: listen to `item`, `itemGone`, `player` and `event` instead');
  }

  /** Leaves for good: the socket closes and nothing reconnects. The room keeps the place for its grace period. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.hiddenTimer);
    clearTimeout(this.retryTimer);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility);
    this.socket?.dispose();
    if (!this.socket) this.setStatus('closed');
    this.settle.reject(new Error('RemotePhysics: disposed before the room answered'));
    for (const e of [...this.bound.values(), this.own]) if (e) e.pose = undefined;
    this.bound.clear();
    this.own = undefined;
    this.timeline?.clear();
    for (const list of Object.values(this.listeners)) list.length = 0;
  }

  /** Drops the connection as a network would, to try the reconnection. */
  drop() {
    this.socket?.drop();
  }

  // A hidden tab's timers slow to one a minute, which a room would take for a dead connection over
  // and over. Leave after a while instead, and come back with the tab, as the same player.
  private onVisibility = () => {
    clearTimeout(this.hiddenTimer);
    if (document.hidden) this.hiddenTimer = setTimeout(() => this.socket?.rest(), HIDDEN_MS);
    else this.socket?.wake();
  };

  private async connect(http: string, ws: string) {
    const description = await this.describe(http);
    if (!description || this.disposed) return;
    if (description.protocol !== PROTOCOL) {
      this.setStatus('outdated');
      return this.fail(new Error(`RemotePhysics: the room at ${http} speaks protocol ${description.protocol}, this library ${PROTOCOL}`));
    }
    this.description = description;
    this.msPerTick = 1000 / description.tick;
    this.heights = description.terrain?.heights.slice() ?? [];
    for (const solid of description.bodies) if (solid.name) this.names.set(solid.id!, solid.name);
    this.timeline = new Timeline({ tick: description.tick, snap: description.snap, delay: this.options.delay });
    for (const action of this.held) {
      if (description.actions.includes(action)) continue;
      this.held.delete(action);
      this.fail(new UnsupportedPhysicsError('RemotePhysics.hold', `the room has no action '${action}'`));
    }
    this.socket = new RoomSocket({
      url: ws,
      storage: this.options.storage,
      WebSocket: this.options.WebSocket,
      onMessage: (message, now) => this.receive(message, this.options.now ? this.now() : now),
      onStatus: (status) => {
        this.setStatus(status);
        if (status === 'outdated') this.outdated();
      },
    });
  }

  private async describe(base: string): Promise<RoomDescription | undefined> {
    const get = this.options.fetch ?? fetch;
    while (!this.disposed) {
      try {
        const response = await get(`${base}/world.json`, { cache: 'no-store' });
        if (response.ok) return await response.json();
      } catch {
        // the room is restarting
      }
      await new Promise((done) => (this.retryTimer = setTimeout(done, DESCRIBE_RETRY_MS)));
    }
    return undefined;
  }

  private setStatus(status: RoomStatus) {
    if (status === this.status) return;
    this.status = status;
    this.emit('status', status);
  }

  private emit<K extends keyof RemotePhysicsEvents>(event: K, ...args: Parameters<RemotePhysicsEvents[K]>) {
    for (const handler of [...this.listeners[event]]) (handler as (...a: Parameters<RemotePhysicsEvents[K]>) => void)(...args);
  }

  /** Reports what cannot be done where no caller is there to catch it: to `ready`, to `error`, to the console. */
  private fail(error: Error) {
    this.settle.reject(error);
    if (this.listeners.error.length) this.emit('error', error);
    else console.error(error);
  }

  private strayBody(key: string) {
    return new UnsupportedPhysicsError('RemotePhysics.add', `the room has no body '${key}', and a page cannot add one: a room simulates the world it was started with. Give the entity the \`key\` of one of the room's bodies as its id, or make it static`);
  }

  /** The page was built for another room than the one that answered. */
  private outdated() {
    this.fail(new Error('RemotePhysics: the room runs another world or protocol than this page was built for'));
    if (!this.options.reloadOutdated || typeof location === 'undefined') return;
    try {
      // Once, not in a loop: a page that is still outdated after a reload stays as it is.
      if (Date.now() - Number(sessionStorage.getItem(RELOADED)) < 10_000) return;
      sessionStorage.setItem(RELOADED, String(Date.now()));
    } catch {
      return; // without storage there is no telling a loop from a first time
    }
    location.reload();
  }

  private flush() {
    const { socket, intent } = this;
    if (!socket || !this.description) return;
    const now = this.now();
    const { x, z } = intent;
    // A key held down asks for a jump every frame: it is one input every INPUT_MS, like any other.
    const jump = intent.jump && now - this.jumpAt >= INPUT_MS;
    const looks = intent.yaw !== undefined && intent.pitch !== undefined;
    const [yaw, pitch] = [intent.yaw ?? this.sent.yaw, intent.pitch ?? this.sent.pitch];
    let act = 0;
    this.description.actions.forEach((action, i) => this.held.has(action) && (act |= 1 << i));
    const holding = x !== 0 || z !== 0 || act !== 0;
    if (holding || jump) socket.wake();
    const turn = Math.atan2(Math.sin(yaw - this.sent.yaw), Math.cos(yaw - this.sent.yaw));
    const changed = Math.abs(x - this.sent.x) > 0.02 || Math.abs(z - this.sent.z) > 0.02 || Math.abs(turn) > 0.01 || Math.abs(pitch - this.sent.pitch) > 0.01;
    const due = now - this.sentAt;
    if (!jump && act === this.sent.act && !(changed && due >= INPUT_MS) && !(holding && due >= KEEPALIVE_MS)) return;
    intent.jump = false; // sent or not: a jump asked for while the connection was down is not owed later
    if (jump) this.jumpAt = now;
    const round = (v: number) => Math.round(v * 1000) / 1000;
    const sent = socket.send({
      t: 'in', seq: this.seq + 1, x: round(x), z: round(z),
      ...(jump && { jump }), ...(looks && { yaw: round(yaw), pitch: round(pitch) }), ...(act && { act }),
    });
    if (!sent) return;
    this.seq++;
    this.sent = { x, z, yaw, pitch, act };
    this.sentAt = now;
  }

  private setPlayer(id: number, slot: number, counters: number[], away: boolean, act: number): RemotePlayer {
    let player = this.players.get(id);
    if (!player) this.players.set(id, (player = { id, slot, you: false, away, counters: {}, actions: [] }));
    Object.assign(player, { slot, away, you: id === this.you, counters: this.named(counters), actions: this.acting(act) });
    return player;
  }

  private named(values: number[]): Record<string, number> {
    return Object.fromEntries(this.description!.counters.map((counter, i) => [counter.name, values[i] ?? 0]));
  }

  private acting(bits: number): string[] {
    return this.description!.actions.filter((_, i) => bits & (1 << i));
  }

  private addItem([id, kind, x, z]: ItemEntry, put: boolean) {
    if (this.items.has(id)) return;
    const item = { id, x, z, ...this.description!.items[kind] };
    this.items.set(id, item);
    this.emit('item', item, put);
  }

  /** The columns whose top is not what `heights` has for them. */
  private changedSince(heights: number[]): ColumnEntry[] {
    const columns: ColumnEntry[] = [];
    this.heights.forEach((top, i) => top !== heights[i] && columns.push([i, top]));
    return columns;
  }

  /** Makes the body of `id` known, in the state the room gave for tick `k`. Returns it when it is new. */
  private setBody(id: number, state: number[], k: number, from: { kind: 'box' | 'ball'; size: Vec3; mass: number; look?: string }, player?: RemotePlayer): RemoteBody | undefined {
    this.timeline!.add(id, state, k);
    if (this.bodies.has(id)) return undefined;
    const body: RemoteBody = {
      id, key: this.names.get(id) ?? String(id), kind: from.kind, size: from.size, mass: from.mass, look: from.look, player,
      position: [state[0], state[1], state[2]], quaternion: [state[3], state[4], state[5], state[6]],
      read: (position, quaternion) => this.timeline?.read(id, position, quaternion) ?? false,
    };
    this.bodies.set(id, body);
    this.byKey.set(body.key, body);
    return body;
  }

  private dropBody(id: number) {
    const body = this.bodies.get(id);
    if (!body) return;
    this.bodies.delete(id);
    this.byKey.delete(body.key);
    this.timeline!.remove(id);
    this.emit('bodyGone', body);
  }

  private playerBody() {
    const { radius, mass, look } = this.description!.player;
    return { kind: 'ball' as const, size: [radius, 0, 0] as Vec3, mass, look };
  }

  /** Takes one message of the room, received at local time `now` (ms). The socket calls it; a test can too. */
  receive(message: ServerMessage, now: number) {
    const description = this.description;
    const timeline = this.timeline;
    if (!description || !timeline || this.disposed) return;
    switch (message.t) {
      case 'welcome': {
        // The room restarted with another world: this page's scenery is the old one's.
        if (message.world !== description.version) return void this.socket?.refuse();
        this.you = message.you;
        timeline.clear();
        timeline.sync(message.k * this.msPerTick, now);
        const states = new Map(message.b.map((body) => [body[0], body.slice(1)]));
        const here = new Set(message.players.map((entry) => entry.id));
        for (const [id, player] of this.players) {
          if (here.has(id)) continue;
          this.players.delete(id);
          this.emit('playerGone', player);
        }
        const players = message.players.map((entry) => this.setPlayer(entry.id, entry.slot, entry.counters, !!entry.away, entry.act ?? 0));
        for (const id of [...this.bodies.keys()]) if (!states.has(id)) this.dropBody(id);
        // What was already drawn stays: only its track starts again from the room's picture.
        const added: RemoteBody[] = [];
        for (const solid of description.bodies) {
          const state = states.get(solid.id!);
          const body = state && this.setBody(solid.id!, state, message.k, solid);
          if (body) added.push(body);
        }
        for (const player of players) {
          const state = states.get(player.id);
          const body = state && this.setBody(player.id, state, message.k, this.playerBody(), player);
          if (body) added.push(body);
        }
        added.forEach((body) => this.emit('body', body));

        // The terrain as the room has it: what it started as, with what changed. Only what
        // differs from what this page already drew is announced.
        if (description.terrain) {
          const before = this.heights;
          this.heights = description.terrain.heights.slice();
          for (const [index, top] of message.terrain) this.heights[index] = top;
          const columns = this.changedSince(before);
          if (columns.length) this.emit('terrain', { columns });
        }
        const lying = new Set(message.items.map((entry) => entry[0]));
        for (const [id, item] of this.items) {
          if (lying.has(id)) continue;
          this.items.delete(id);
          this.emit('itemGone', item);
        }
        for (const entry of message.items) this.addItem(entry, false);
        players.forEach((player) => this.emit('player', player));

        if (!this.synced) {
          this.synced = true;
          // Bodies the page added before the room had said what it has.
          for (const [key, entity] of this.bound) {
            if (this.byKey.has(key)) continue;
            this.bound.delete(key);
            entity.pose = undefined;
            if ((entity.mass ?? 0) > 0) this.fail(this.strayBody(key));
          }
          this.settle.resolve();
        }
        this.emit('sync', { resumed: !!message.resumed });
        for (const [name, data] of message.events ?? []) this.emit('event', name, data);
        break;
      }
      case 'add': {
        if (this.players.has(message.id)) break;
        const player = this.setPlayer(message.id, message.slot, message.counters, false, 0);
        const body = this.setBody(message.id, message.s, message.k, this.playerBody(), player);
        if (body) this.emit('body', body);
        this.emit('player', player);
        break;
      }
      case 'del': {
        const player = this.players.get(message.id);
        this.players.delete(message.id);
        this.dropBody(message.id);
        if (player) this.emit('playerGone', player);
        break;
      }
      case 'p': {
        const player = this.players.get(message.id);
        if (!player) break;
        if (message.counters) player.counters = this.named(message.counters);
        if (message.away !== undefined) player.away = message.away;
        if (message.act !== undefined) player.actions = this.acting(message.act);
        this.emit('player', player);
        break;
      }
      case 'terrain':
        for (const [index, top] of message.cols) this.heights[index] = top;
        this.emit('terrain', { columns: message.cols, by: this.players.get(message.by ?? 0), at: message.at });
        break;
      case 'put':
        for (const entry of message.items) this.addItem(entry, true);
        break;
      case 'take': {
        const item = this.items.get(message.item);
        if (!item) break;
        this.items.delete(message.item);
        this.emit('itemGone', item, this.players.get(message.by));
        break;
      }
      case 'e':
        this.emit('event', message.name, message.data);
        break;
      case 's':
        if (timeline.snapshot(message.n, message.k, message.b, now)) this.snapshots++;
        this.acked = message.ack;
        break;
    }
  }
}
