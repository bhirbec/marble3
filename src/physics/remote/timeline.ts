import type { PoseSource } from '../../entity/physic';
import type { BodyState } from './protocol';

/* The room's bodies as the server last described them, replayed a little in the past so that
   there is a snapshot on each side of the moment drawn. Three clocks meet here and none drives
   another: the room steps its physics (60 a second), sends snapshots (20 a second), and the page
   draws a frame whenever the display asks. Each frame reads every body at one server time,
   `delay` behind the newest snapshot: positions go in a straight line between the two snapshots
   round that time, rotations along the shorter arc.

   This is a replay of what the room already decided, not a second simulation: nothing here
   collides, and a body is never shown anywhere the room did not put it, except for
   MAX_EXTRAPOLATION_MS along its last velocity when a snapshot is late. */

export interface TimelineOptions {
  /** Physics steps and snapshots per second, from the room's description. */
  tick: number;
  snap: number;
  /** How far in the past the room is drawn, in ms. Default: two snapshot intervals. */
  delay?: number;
}

interface Sample {
  /** Server time, in ms. */
  t: number;
  /** Position, rotation, linear velocity, angular velocity. */
  s: number[];
}

/** The longest `delay` taken: past it a room is not played, it is watched. */
export const MAX_DELAY_MS = 500;
// A body is not shown further than this past its last state: enough to ride out one late snapshot.
const MAX_EXTRAPOLATION_MS = 150;
// Two states further apart than this are a teleport (a reset, a respawn), shown as a cut.
const TELEPORT = 5;
// How many arrival times the clock keeps: two seconds of snapshots at 20 Hz.
const CLOCK_WINDOW = 40;
// States kept for one body whatever the clock does: a hidden tab draws no frame, and its buffer must not grow.
const MAX_SAMPLES = 32;

type Vector = Parameters<PoseSource['read']>[0];
type Quaternion = Parameters<PoseSource['read']>[1];

/** Writes the rotation a share `u` of the way from `from` to `to` (states: x y z w at 3..6), by the shorter way. */
const slerp = (from: number[], to: number[], u: number, out: Quaternion) => {
  let [x, y, z, w] = [to[3], to[4], to[5], to[6]];
  let dot = from[3] * x + from[4] * y + from[5] * z + from[6] * w;
  if (dot < 0) [x, y, z, w, dot] = [-x, -y, -z, -w, -dot];
  let [p, q] = [1 - u, u];
  // Nearly the same rotation: the straight line is the arc, and the formula below divides by zero.
  if (dot < 0.9995) {
    const angle = Math.acos(dot);
    [p, q] = [Math.sin((1 - u) * angle) / Math.sin(angle), Math.sin(u * angle) / Math.sin(angle)];
  }
  const [rx, ry, rz, rw] = [from[3] * p + x * q, from[4] * p + y * q, from[5] * p + z * q, from[6] * p + w * q];
  const length = Math.hypot(rx, ry, rz, rw) || 1;
  out.set(rx / length, ry / length, rz / length, rw / length);
};

class Track {
  samples: Sample[] = [];
  /** The snapshot its newest state came in. */
  seq = 0;

  constructor(private timeline: Timeline) {}

  /** `rested`: the snapshot before this one arrived and left the body out, so it had not moved. */
  push(t: number, s: number[], rested = false) {
    const last = this.samples[this.samples.length - 1];
    if (last && t <= last.t) return;
    // It stood still until one interval ago, rather than creeping here since its last state.
    if (last && rested && t - this.timeline.interval > last.t) this.samples.push({ t: t - this.timeline.interval, s: last.s });
    this.samples.push({ t, s });
    // Keep what the drawn moment can still fall between.
    const keep = this.timeline.time - 2 * this.timeline.interval;
    while (this.samples.length > 2 && (this.samples[1].t < keep || this.samples.length > MAX_SAMPLES)) this.samples.shift();
  }

  read(position: Vector, quaternion: Quaternion): boolean {
    const { samples } = this;
    if (samples.length === 0) return false;
    const t = this.timeline.time;
    const last = samples[samples.length - 1];
    // A body that just appeared has one state: it is shown there at once.
    if (samples.length === 1 || t >= last.t) {
      const ahead = Math.min(Math.max(0, t - last.t), MAX_EXTRAPOLATION_MS) / 1000;
      const s = last.s;
      position.set(s[0] + s[7] * ahead, s[1] + s[8] * ahead, s[2] + s[9] * ahead);
      quaternion.set(s[3], s[4], s[5], s[6]);
      return true;
    }
    let i = samples.length - 2;
    while (i > 0 && samples[i].t > t) i--;
    const from = samples[i].s;
    const to = samples[i + 1].s;
    let u = Math.min(1, Math.max(0, (t - samples[i].t) / (samples[i + 1].t - samples[i].t)));
    if (Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) > TELEPORT) u = u < 1 ? 0 : 1;
    position.set(from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u, from[2] + (to[2] - from[2]) * u);
    slerp(from, to, u, quaternion);
    return true;
  }
}

export class Timeline {
  /** Milliseconds between snapshots. */
  readonly interval: number;
  readonly delay: number;
  /** The server time being drawn, in ms. `advance()` moves it once a frame. */
  time = 0;
  /** Sequence number of the last snapshot applied. */
  seq = 0;
  /** Snapshots refused as late or repeated. */
  stale = 0;

  private msPerTick: number;
  private tracks = new Map<number, Track>();
  // Local arrival time minus server time, per snapshot. The smallest is the least delayed one.
  private offsets: number[] = [];
  private offset = Infinity;

  constructor({ tick, snap, delay }: TimelineOptions) {
    this.msPerTick = 1000 / tick;
    this.interval = 1000 / snap;
    this.delay = Math.min(MAX_DELAY_MS, Math.max(0, delay ?? 2 * this.interval));
  }

  /** Forgets every body and the clock: a new connection starts from its welcome. */
  clear() {
    this.tracks.clear();
    this.offsets = [];
    this.offset = Infinity;
    this.seq = 0;
    this.time = 0;
  }

  /** A body appeared, with the state it has at server tick `k`. */
  add(id: number, state: number[], k: number) {
    const track = new Track(this);
    track.push(k * this.msPerTick, state);
    track.seq = this.seq;
    this.tracks.set(id, track);
  }

  remove(id: number) {
    this.tracks.delete(id);
  }

  has(id: number) {
    return this.tracks.has(id);
  }

  /** Writes where body `id` is at the moment drawn. False, and nothing written, once it has left. */
  read(id: number, position: Vector, quaternion: Quaternion): boolean {
    return this.tracks.get(id)?.read(position, quaternion) ?? false;
  }

  /**
   * Takes a snapshot received at local time `now` (ms). Returns false, and changes nothing, for
   * one that is not newer than the last. States of bodies this side has not been told of are
   * skipped: their `add` is on its way, or they have left.
   */
  snapshot(n: number, k: number, bodies: BodyState[], now: number): boolean {
    if (n <= this.seq) {
      this.stale++;
      return false;
    }
    // Only an unbroken sequence shows that a body missing from the last snapshot was at rest.
    const unbroken = n === this.seq + 1;
    this.seq = n;
    const t = k * this.msPerTick;
    this.sync(t, now);
    for (const body of bodies) {
      const track = this.tracks.get(body[0]);
      if (!track) continue;
      track.push(t, body.slice(1), unbroken && track.seq < n - 1);
      track.seq = n;
    }
    return true;
  }

  /** Feeds the clock without a snapshot: the welcome's tick. */
  sync(serverTime: number, now: number) {
    this.offsets.push(now - serverTime);
    if (this.offsets.length > CLOCK_WINDOW) this.offsets.shift();
    this.offset = Math.min(...this.offsets);
  }

  /** Sets the moment to draw, for local time `now`. Once a frame, before any body is read. */
  advance(now: number) {
    if (this.offset === Infinity) return;
    const target = now - this.offset - this.delay;
    // When the connection slows the estimate steps back; hold still rather than replay, unless it is far off.
    this.time = target < this.time && this.time - target < 250 ? this.time : target;
  }

  /** How far the newest state of a body is ahead of the moment drawn, in ms: the buffer left. */
  lead(id: number): number {
    const samples = this.tracks.get(id)?.samples;
    return samples?.length ? samples[samples.length - 1].t - this.time : 0;
  }
}
