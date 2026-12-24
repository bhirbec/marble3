/* The room protocol: what a server must serve for `RemotePhysics` to draw its world. A room is one
   HTTP resource, `<room>/world.json` (a `RoomDescription`: everything that does not change while
   the room runs), and one WebSocket, `<room>/ws`, carrying the JSON text messages below.
   `messages.json` beside this file holds one example of every message; this library's tests are
   held to it, and a server's should be.

   Nothing here names a game. What a room's game adds travels as data the provider passes on
   without reading: `look` and `kind` strings, counter and action names, `game`, and `e` events. */

/** The protocol this library speaks. A room of another version closes the socket with CLOSE_VERSION. */
export const PROTOCOL = 4;

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];

/** One box or ball of the world. Those with an `id` move, and snapshots name them by it. */
export interface Solid {
  id?: number;
  /** Unique in the world when given: an entity whose `id` is this name is drawn as this body. */
  name?: string;
  kind: 'box' | 'ball';
  /** A box's width, height and depth; a ball's radius first. */
  size: Vec3;
  pos: Vec3;
  quat: Quat;
  mass: number;
  /** The game's word for what it looks like: the page decides. */
  look?: string;
}

/** The body each player gets and how the room drives it from what its player holds. */
export interface PlayerBody {
  radius: number;
  mass: number;
  accel: number;
  airControl: number;
  maxSpeed: number;
  jump: number;
  brake: number;
  /** Its rotation is where its player looks, not a ball's roll. */
  upright: boolean;
  /** How far above its feet its eye is. */
  eye: number;
  look?: string;
}

/**
 * A square of columns, `n` a side, centred on the origin: a column is one unit wide and
 * `heights[z * n + x]` is its top, as the world was built. Messages say which changed since.
 */
export interface Terrain {
  n: number;
  heights: number[];
  /** Columns at this height are open space. */
  void: number;
}

/** A kind of item: a player within `reach` of one, body to body, touches it. */
export interface ItemKind {
  kind: string;
  reach: number;
}

/** A per-player number the room keeps, under the name its game gave it. */
export interface Counter {
  name: string;
  start: number;
  max: number;
}

/** `<room>/world.json`. */
export interface RoomDescription {
  protocol: number;
  /** A digest of the rest; a welcome that names another one means the page is out of date. */
  version: string;
  /** Physics steps and snapshots per second. */
  tick: number;
  snap: number;
  /** Seconds a player that disconnected keeps its place. */
  grace: number;
  name: string;
  players: number;
  gravity: number;
  /** Half the side of the square the world fits in. */
  extent: number;
  fallBelow: number;
  terrain?: Terrain;
  statics: Solid[];
  bodies: Solid[];
  player: PlayerBody;
  spawns: Vec3[];
  /** The kinds of item there are; a message names one by its place here. */
  items: ItemKind[];
  /** What the room counts for each player; messages give the values in this order. */
  counters: Counter[];
  /** What a player can hold besides a direction; bit `i` of an `act` is `actions[i]`. */
  actions: string[];
  /** Whatever else the room's game publishes for its page. */
  game?: Record<string, unknown>;
}

/** A body in a message: its id, then position, rotation (x y z w), linear and angular velocity. */
export type BodyState = number[];
/** An item in a message: its id, its kind's place in the description's `items`, x and z. It lies on the terrain. */
export type ItemEntry = [number, number, number, number];
/** A column of the terrain in a message: its index in `terrain.heights`, and its top now. */
export type ColumnEntry = [number, number];
/** An event of the room's game: its name and whatever the game sends with it. */
export type GameEvent = [string, unknown];

export interface PlayerEntry {
  /** Its body's id. */
  id: number;
  slot: number;
  counters: number[];
  away?: boolean;
  /** The actions it holds, as bits. */
  act?: number;
}

export type ServerMessage =
  /** The whole picture: on joining, on resuming, and whenever the room starts its world again. */
  | {
      t: 'welcome'; v: number; you: number; slot: number; world: string; k: number;
      resume?: string; resumed?: boolean; players: PlayerEntry[]; items: ItemEntry[]; terrain: ColumnEntry[];
      events?: GameEvent[]; b: BodyState[];
    }
  /** A player's body appeared, and left for good. */
  | { t: 'add'; id: number; slot: number; k: number; counters: number[]; s: number[] }
  | { t: 'del'; id: number }
  /** What changed about a player: its counters, whether it is away, the actions it holds. */
  | { t: 'p'; id: number; counters?: number[]; away?: boolean; act?: number }
  /** Columns of the terrain changed; `by` and `at` when a player's action did it, and where. */
  | { t: 'terrain'; cols: ColumnEntry[]; by?: number; at?: Vec3 }
  | { t: 'put'; items: ItemEntry[] }
  /** An item is gone: `by` is the player that took it, 0 when the room let it go. */
  | { t: 'take'; item: number; by: number }
  | { t: 'e'; name: string; data?: unknown }
  /** The bodies whose state changed since the last snapshot; with `f`, all of them. */
  | { t: 's'; n: number; k: number; ack: number; f?: 1; b: BodyState[] }
  | { t: 'pong'; c: number; k: number }
  | { t: 'full' };

export type ClientMessage =
  | { t: 'hello'; v: number; resume?: string }
  /**
   * What the player holds: a direction in world x and z, a jump, where it looks (`yaw` about the
   * vertical from +z towards +x, `pitch` up from level, in radians) and its actions, as bits.
   */
  | { t: 'in'; seq: number; x: number; z: number; jump?: true; yaw?: number; pitch?: number; act?: number }
  | { t: 'ping'; c: number };

/** Close codes a room ends a connection with, besides the standard ones. */
export const CLOSE_IDLE = 4000;
export const CLOSE_FULL = 4001;
export const CLOSE_REPLACED = 4003;
export const CLOSE_VERSION = 4004;
