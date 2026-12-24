import { describe, expect, it } from 'vitest';

import { Timeline } from '../../../src/physics/remote';

// 60 Hz physics, 20 Hz snapshots: a snapshot every 3 ticks, 50 ms apart, drawn 100 ms back.
const options = { tick: 60, snap: 20 };
const at = (x: number, y = 0.5, z = 0, vx = 0) => [x, y, z, 0, 0, 0, 1, vx, 0, 0, 0, 0, 0];
// The targets a renderer would pass: anything with a `set`.
const position = { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { Object.assign(this, { x, y, z }); } };
const quaternion = { x: 0, y: 0, z: 0, w: 1, set(x: number, y: number, z: number, w: number) { Object.assign(this, { x, y, z, w }); } };
const read = (room: Timeline, id: number) => (room.read(id, position as never, quaternion as never) ? [position.x, position.y, position.z] : null);

// A room whose clock runs with no network delay: snapshot of tick k arrives at k / 60 s.
const ms = (tick: number) => (tick * 1000) / 60;

describe('Timeline', () => {
  it('shows a body the moment it is known: a late joiner sees the room as it is', () => {
    const room = new Timeline(options);
    room.sync(ms(600), 5000);
    room.add(7, at(3, 0.5, -2), 600);
    room.advance(5000);
    expect(read(room, 7)).toEqual([3, 0.5, -2]);
  });

  it('gives nothing for a body it was never told of, or that left', () => {
    const room = new Timeline(options);
    expect(read(room, 1)).toBeNull();
    room.add(1, at(0), 0);
    room.remove(1);
    expect(read(room, 1)).toBeNull();
    expect(room.has(1)).toBe(false);
  });

  it('draws between the two snapshots around the moment shown', () => {
    const room = new Timeline(options);
    room.add(1, at(0), 0);
    for (let n = 1; n <= 6; n++) room.snapshot(n, n * 3, [[1, ...at(n)]], ms(n * 3));
    // Tick 18 has arrived at 300 ms; 100 ms back is 200 ms, tick 12: exactly snapshot 4.
    room.advance(300);
    expect(read(room, 1)![0]).toBeCloseTo(4, 5);
    // 25 ms later the moment drawn is halfway between snapshots 4 and 5.
    room.advance(325);
    expect(read(room, 1)![0]).toBeCloseTo(4.5, 5);
  });

  it('turns by the shortest way between two rotations', () => {
    const room = new Timeline(options);
    const quarter = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }; // a quarter turn about the vertical
    room.add(1, at(0), 0);
    room.snapshot(1, 3, [[1, 0, 0.5, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]], ms(3));
    room.snapshot(2, 6, [[1, 0, 0.5, 0, quarter.x, quarter.y, quarter.z, quarter.w, 0, 0, 0, 0, 0, 0]], ms(6));
    room.snapshot(3, 9, [[1, 0, 0.5, 0, quarter.x, quarter.y, quarter.z, quarter.w, 0, 0, 0, 0, 0, 0]], ms(9));
    room.advance(ms(3) + 100 + 25); // halfway between snapshots 1 and 2
    room.read(1, position as never, quaternion as never);
    expect(2 * Math.acos(quaternion.w)).toBeCloseTo(Math.PI / 4, 4);
    expect(Math.hypot(quaternion.x, quaternion.y, quaternion.z, quaternion.w)).toBeCloseTo(1, 6);
  });

  it('reads a rotation and its negative as the same one', () => {
    const room = new Timeline(options);
    room.add(1, at(0), 0);
    room.snapshot(1, 3, [[1, 0, 0.5, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]], ms(3));
    // The same quarter turn, written with every sign flipped: a server's angle wrapping round.
    room.snapshot(2, 6, [[1, 0, 0.5, 0, 0, -Math.SQRT1_2, 0, -Math.SQRT1_2, 0, 0, 0, 0, 0, 0]], ms(6));
    room.snapshot(3, 9, [[1, 0, 0.5, 0, 0, -Math.SQRT1_2, 0, -Math.SQRT1_2, 0, 0, 0, 0, 0, 0]], ms(9));
    room.advance(ms(3) + 100 + 25);
    room.read(1, position as never, quaternion as never);
    expect(2 * Math.acos(Math.abs(quaternion.w))).toBeCloseTo(Math.PI / 4, 4);
  });

  it('refuses a snapshot that is late or repeated, and keeps what it had', () => {
    const room = new Timeline(options);
    room.add(1, at(0), 0);
    expect(room.snapshot(5, 15, [[1, ...at(5)]], ms(15))).toBe(true);
    expect(room.snapshot(5, 15, [[1, ...at(99)]], ms(15))).toBe(false);
    expect(room.snapshot(4, 12, [[1, ...at(99)]], ms(15))).toBe(false);
    expect(room.stale).toBe(2);
    room.advance(ms(15) + 500);
    expect(read(room, 1)![0]).toBe(5);
  });

  it('skips states of bodies it has not been told of', () => {
    const room = new Timeline(options);
    room.add(1, at(0), 0);
    expect(room.snapshot(1, 3, [[1, ...at(1)], [42, ...at(9)]], ms(3))).toBe(true);
    expect(room.has(42)).toBe(false);
  });

  it('holds a body left out of snapshots still, then moves it, instead of creeping', () => {
    const room = new Timeline(options);
    room.add(1, at(0), 0);
    room.snapshot(1, 3, [[1, ...at(0)]], ms(3));
    // Snapshots 2 to 9 arrive without the body: it is at rest.
    for (let n = 2; n <= 9; n++) room.snapshot(n, n * 3, [], ms(n * 3));
    // It is hit, and snapshot 10 has it a unit away.
    room.snapshot(10, 30, [[1, ...at(1)]], ms(30));
    room.advance(ms(27) + 100 - 10); // 10 ms before snapshot 9's moment
    expect(read(room, 1)![0]).toBe(0);
    room.advance(ms(27) + 100 + 25); // halfway from snapshot 9 to 10
    expect(read(room, 1)![0]).toBeCloseTo(0.5, 5);
  });

  it('does not take a missed snapshot for a body at rest', () => {
    const room = new Timeline(options);
    room.add(1, at(0), 0);
    room.snapshot(1, 3, [[1, ...at(1)]], ms(3));
    // Snapshot 2 never arrives (the server replaced it); 3 does.
    room.snapshot(3, 9, [[1, ...at(3)]], ms(9));
    room.advance(ms(6) + 100); // the missing snapshot's moment: halfway, still moving
    expect(read(room, 1)![0]).toBeCloseTo(2, 5);
  });

  it('carries on along the velocity when a snapshot is late, but not for long', () => {
    const room = new Timeline(options);
    room.add(1, at(0, 0.5, 0, 2), 0);
    room.snapshot(1, 3, [[1, ...at(0.1, 0.5, 0, 2)]], ms(3));
    room.advance(ms(3) + 100 + 50); // 50 ms past the last state, at 2 units a second
    expect(read(room, 1)![0]).toBeCloseTo(0.2, 5);
    room.advance(ms(3) + 100 + 5000);
    expect(read(room, 1)![0]).toBeCloseTo(0.1 + 2 * 0.15, 5);
  });

  it('cuts across a teleport instead of sliding through the world', () => {
    const room = new Timeline(options);
    room.add(1, at(0), 0);
    room.snapshot(1, 3, [[1, ...at(0)]], ms(3));
    room.snapshot(2, 6, [[1, ...at(12)]], ms(6));
    room.advance(ms(3) + 100 + 25);
    expect(read(room, 1)![0]).toBe(0);
    room.advance(ms(6) + 100);
    expect(read(room, 1)![0]).toBe(12);
  });

  it('times the room by the least delayed snapshot, so jitter does not shake it', () => {
    const room = new Timeline(options);
    room.add(1, at(0), 0);
    // Network delay 40 ms, with one snapshot held up another 30 ms.
    for (let n = 1; n <= 8; n++) room.snapshot(n, n * 3, [[1, ...at(n)]], ms(n * 3) + 40 + (n === 5 ? 30 : 0));
    room.advance(ms(24) + 40);
    expect(room.time).toBeCloseTo(ms(24) - 100, 5);
    // When every snapshot starts arriving later, the moment drawn waits rather than going back.
    const before = room.time;
    for (let n = 9; n <= 60; n++) room.snapshot(n, n * 3, [[1, ...at(n)]], ms(n * 3) + 90);
    room.advance(ms(24) + 41);
    expect(room.time).toBeGreaterThanOrEqual(before);
  });

  it('starts over on a new connection', () => {
    const room = new Timeline(options);
    room.add(1, at(0), 0);
    room.snapshot(40, 120, [[1, ...at(4)]], ms(120));
    room.clear();
    expect(room.has(1)).toBe(false);
    room.add(2, at(7), 3);
    expect(room.snapshot(1, 6, [[2, ...at(8)]], ms(6))).toBe(true);
  });

  it('keeps a bounded buffer for a body while no frame is drawn', () => {
    const room = new Timeline(options);
    room.add(1, at(0), 0);
    // A hidden tab: snapshots arrive for a minute and the clock is never advanced.
    for (let n = 1; n <= 1200; n++) room.snapshot(n, n * 3, [[1, ...at(n)]], ms(n * 3));
    room.advance(ms(3600));
    expect(read(room, 1)![0]).toBeCloseTo(1198, 5); // 100 ms back from the newest: two snapshots
    expect(room.lead(1)).toBeCloseTo(100, 5);
    room.advance(ms(3600) - 2000); // further back than the buffer goes: its oldest state, not a crash
    expect(read(room, 1)![0]).toBeGreaterThan(1200 - 33);
  });

  it('draws no further back than half a second, and never ahead of the room', () => {
    expect(new Timeline({ ...options, delay: 5000 }).delay).toBe(500);
    expect(new Timeline({ ...options, delay: -20 }).delay).toBe(0);
    expect(new Timeline({ ...options, delay: 75 }).delay).toBe(75);
    expect(new Timeline(options).delay).toBe(100);
  });
});
