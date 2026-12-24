import * as bullet from '../../../src/bullet';
import type { PhysicEntity } from '../../../src/entity';
import { Box, Sphere } from '../../../src/object';
import { PROTOCOL, type ClientMessage, type RoomDescription, type ServerMessage, type Solid, type Vec3 } from '../../../src/physics/remote';
import { createWorld } from '../world';

/* A room small enough to read: the least a server must do for RemotePhysics to draw its world.
   It runs the engine's own Bullet at 60 steps a second, on a floor, with the boxes it is given
   and a ball for each connection, rolled the way its player holds; it sends a snapshot every
   third step. The test moves its clock (`step()`); nothing here waits. */

const SPEED = 6;

type Connection = { peer: Peer; id: number; body: PhysicEntity; held: { x: number; z: number } };

/** The page's end of a connection: what RemotePhysics takes for a WebSocket. */
class Peer {
  readyState = 0;
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number }) => void;
  constructor(private room: MiniRoom) {
    queueMicrotask(() => {
      this.readyState = 1;
      this.onopen?.();
    });
  }
  send(text: string) {
    this.room.receive(this, JSON.parse(text));
  }
  close(code = 1000) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.room.leave(this);
    this.onclose?.({ code });
  }
}

export class MiniRoom {
  readonly description: RoomDescription;
  tick = 0;
  private world = createWorld();
  private bodies = new Map<number, PhysicEntity>();
  private connections: Connection[] = [];
  private seq = 0;
  private nextId: number;

  constructor(solids: Omit<Solid, 'id' | 'quat'>[], private spawn: Vec3 = [0, 0.5, 0]) {
    this.world.add(new Box({ mass: 0, width: 40, height: 1, depth: 40, position: { x: 0, y: -0.5, z: 0 } }));
    const bodies = solids.map((solid, i) => ({ ...solid, id: i + 1, quat: [0, 0, 0, 1] as [number, number, number, number] }));
    for (const solid of bodies) {
      const [width, height, depth] = solid.size;
      const [x, y, z] = solid.pos;
      this.bodies.set(solid.id, this.world.add(new Box({ width, height, depth, mass: solid.mass, position: { x, y, z } })));
    }
    this.nextId = bodies.length + 1;
    this.description = {
      protocol: PROTOCOL, version: 'mini', tick: 60, snap: 20, grace: 0, name: 'Mini', players: 4, gravity: -10, extent: 20, fallBelow: -10,
      statics: [], bodies, spawns: [spawn], items: [], counters: [], actions: [],
      player: { radius: 0.5, mass: 1, accel: 0, airControl: 0, maxSpeed: SPEED, jump: 0, brake: 0, upright: false, eye: 0.5 },
    };
  }

  /** What makes a RemotePhysics talk to this room instead of the network. */
  get transport() {
    const connect = () => new Peer(this);
    return {
      // Called with `new`: the object it returns is the socket.
      WebSocket: function () { return connect(); } as unknown as typeof WebSocket,
      fetch: (async () => ({ ok: true, json: async () => this.description })) as unknown as typeof fetch,
    };
  }

  receive(peer: Peer, message: ClientMessage) {
    if (message.t === 'hello') {
      const [x, y, z] = this.spawn;
      const id = this.nextId++;
      const body = this.world.add(new Sphere({ radius: 0.5, position: { x, y, z } }));
      this.bodies.set(id, body);
      this.connections.push({ peer, id, body, held: { x: 0, z: 0 } });
      const players = this.connections.map((connection, slot) => ({ id: connection.id, slot, counters: [] }));
      const states = this.states();
      for (const other of this.connections) {
        if (other.peer !== peer) this.send(other.peer, { t: 'add', id, slot: players.length - 1, k: this.tick, counters: [], s: states[states.length - 1].slice(1) });
      }
      this.send(peer, { t: 'welcome', v: PROTOCOL, you: id, slot: players.length - 1, world: 'mini', k: this.tick, resume: `token-${id}`, players, items: [], terrain: [], b: states });
    } else if (message.t === 'in') {
      // Only ever this connection's own body: a message names no body, so it cannot move another's.
      const connection = this.connections.find((c) => c.peer === peer);
      if (connection) connection.held = { x: message.x, z: message.z };
    }
  }

  leave(peer: Peer) {
    this.connections = this.connections.filter((connection) => connection.peer !== peer);
  }

  step(ticks = 1) {
    const velocity = new bullet.btVector3(0, 0, 0);
    for (let i = 0; i < ticks; i++) {
      for (const { body, held } of this.connections) {
        velocity.setValue(held.x * SPEED, body.body.getLinearVelocity().y(), held.z * SPEED);
        body.body.setLinearVelocity(velocity);
        body.body.activate(true);
      }
      this.world.step();
      this.tick++;
      if (this.tick % 3 === 0) {
        this.seq++;
        for (const { peer } of this.connections) this.send(peer, { t: 's', n: this.seq, k: this.tick, ack: 0, f: 1, b: this.states() });
      }
    }
    bullet.destroy(velocity);
  }

  dispose() {
    this.world.dispose();
  }

  private send(peer: Peer, message: ServerMessage) {
    queueMicrotask(() => peer.readyState === 1 && peer.onmessage?.({ data: JSON.stringify(message) }));
  }

  private states() {
    return [...this.bodies].map(([id, { body }]) => {
      const transform = body.getWorldTransform();
      const [p, q, v, w] = [transform.getOrigin(), transform.getRotation(), body.getLinearVelocity(), body.getAngularVelocity()];
      return [id, p.x(), p.y(), p.z(), q.x(), q.y(), q.z(), q.w(), v.x(), v.y(), v.z(), w.x(), w.y(), w.z()];
    });
  }
}
