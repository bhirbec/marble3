/* What the room server sends: /world.json once, then the messages of its WebSocket. The server's
   room/protocol.go and room/world.go are the other side of every type here. */

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];

/** One box or ball. Those with an `id` move, and snapshots name them by it. */
export interface Solid {
  id?: number;
  kind: 'box' | 'ball';
  /** A box's width, height and depth; a ball's radius first. */
  size: Vec3;
  pos: Vec3;
  quat: Quat;
  mass: number;
  color: string;
}

export interface PlayerRules {
  radius: number;
  mass: number;
  accel: number;
  airControl: number;
  maxSpeed: number;
  jump: number;
  brake: number;
}

export interface WorldDescription {
  version: string;
  gravity: number;
  /** Physics steps and snapshots per second. */
  tick: number;
  snap: number;
  friction: number;
  linDamping: number;
  angDamping: number;
  arena: number;
  statics: Solid[];
  bodies: Solid[];
  player: PlayerRules;
  spawns: Vec3[];
  colors: string[];
}

/** A body in a message: its id, then position, rotation, linear and angular velocity. */
export type BodyState = number[];

export type ServerMessage =
  | { t: 'welcome'; you: number; slot: number; world: string; k: number; players: { id: number; slot: number }[]; b: BodyState[] }
  | { t: 'add'; id: number; slot: number; k: number; s: number[] }
  | { t: 'del'; id: number }
  | { t: 's'; n: number; k: number; ack: number; f?: 1; b: BodyState[] }
  | { t: 'reset'; k: number }
  | { t: 'pong'; c: number; k: number }
  | { t: 'full' };

/** Close codes the server ends a connection with, besides the standard ones. */
export const CLOSE_IDLE = 4000;
export const CLOSE_FULL = 4001;
