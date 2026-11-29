import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import * as bullet from '../../src/bullet';
import { StaticMesh } from '../../src/entity/static-mesh';
import { Box, Sphere } from '../../src/object';
import { CreatePhysics } from '../../src/physics';

const R = 0.12;
const STEP = 1 / 240;
type V = [number, number, number];

/** Triangles as one geometry: each `[a, b, c]` wound to face up. */
function geometry(triangles: V[][]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(triangles.flat(2), 3));
  return g;
}

/** `n` × `n` flat cells of 2 m at y = `y` from (`x0`, 0), each split along its diagonal as a terrain grid is. */
function cells(n: number, y = 0, x0 = 0): V[][] {
  const out: V[][] = [];
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const [a, b, cc, d]: V[] = [[x0 + c * 2, y, r * 2], [x0 + c * 2 + 2, y, r * 2], [x0 + c * 2, y, r * 2 + 2], [x0 + c * 2 + 2, y, r * 2 + 2]];
      out.push([a, cc, b], [b, cc, d]);
    }
  return out;
}

/** A ball set off over `ground`, its path a step at a time; `box` drops a 0.5 m crate instead. */
function run(ground: V[][], smooth: boolean, { at, velocity = [0, 0, 0], spin = [0, 0, 0], seconds, box = false }: { at: V; velocity?: V; spin?: V; seconds: number; box?: boolean }) {
  const physics = CreatePhysics();
  const mesh = new StaticMesh(new THREE.Mesh(geometry(ground)), undefined, { smoothEdges: smooth });
  mesh.body.setRestitution(1);
  mesh.body.setFriction(1);
  mesh.registerPhysics(physics.world);
  const ball = box ? new Box({ width: 0.5, height: 0.5, depth: 0.5, mass: 1 }) : new Sphere({ radius: R, mass: 0.046 });
  ball.position = new THREE.Vector3(...at);
  ball.body.setRestitution(0.25);
  ball.body.setFriction(0.8);
  ball.body.setDamping(0, 0);
  ball.body.setActivationState(4);
  ball.registerPhysics(physics.world);
  const vec = new bullet.btVector3(...spin);
  ball.body.setAngularVelocity(vec);
  vec.setValue(...velocity);
  ball.body.setLinearVelocity(vec);
  bullet.destroy(vec);
  const path: Array<{ p: V; v: V; turn: number }> = [];
  for (let i = 0; i < seconds / STEP; i++) {
    physics.world.stepSimulation(STEP, 0, STEP);
    const t = ball.body.getWorldTransform();
    const [o, q, lv] = [t.getOrigin(), t.getRotation(), ball.body.getLinearVelocity()];
    path.push({ p: [o.x(), o.y(), o.z()], v: [lv.x(), lv.y(), lv.z()], turn: 2 * Math.acos(Math.min(1, Math.abs(q.w()))) });
  }
  ball.unregisterPhysics(physics.world);
  mesh.unregisterPhysics(physics.world);
  ball.dispose();
  mesh.dispose();
  physics.dispose();
  return path;
}

/** Touching down at (0, −16, 20) m/s, 3 cm short of the first cell's diagonal: the velocity 0.15 s on. */
const landing = (smooth: boolean) => run(cells(2), smooth, { at: [0.979, R + 0.7625, -0.021], velocity: [0, -15.5, 20], seconds: 0.15 }).at(-1)!.v;
/** Rolling at 8 m/s along +x over two diagonals and a grid line, from 21 starting lines a centimetre apart: the highest hop. */
const hop = (smooth: boolean) =>
  Math.max(...Array.from({ length: 21 }, (_, i) => run(cells(2), smooth, { at: [0.2, R, 0.9 + i * 0.01], velocity: [8, 0, 0], spin: [0, 0, -8 / R], seconds: 0.4 }).map((s) => s.p[1] - R)).flat());

describe('StaticMesh smoothEdges', () => {
  it('a ball landing beside the shared edge of two flat triangles comes off it straight, not thrown sideways', () => {
    // Bullet alone: −4.26 m/s across a floor with no slope.
    expect(landing(false)[0]).toBeLessThan(-2);
    expect(Math.abs(landing(true)[0])).toBeLessThan(1e-3);
  });

  it('a ball rolling across flat triangles stays on them', () => {
    expect(hop(false)).toBeGreaterThan(0.02);
    expect(hop(true)).toBeLessThan(1e-3);
  });

  it('keeps the edges that are real: a 90° ledge the ball rolls over, and the end of the mesh', () => {
    // A 2 m shelf whose edge drops 0.5 m down a wall to a lower floor; the ball starts past its diagonal.
    const wall: V[][] = [[[2, 0, 0], [2, 0, 2], [2, -0.5, 0]], [[2, -0.5, 0], [2, 0, 2], [2, -0.5, 2]]];
    const ledge = [...cells(1), ...wall, ...cells(2, -0.5, 2)];
    const over = { at: [0.8, R, 1.3] as V, velocity: [3, 0, 0] as V, spin: [0, 0, -3 / R] as V, seconds: 0.55 };
    const [bullet, smoothed] = [run(ledge, false, over), run(ledge, true, over)];
    // Until it is clear of the ledge's edge, the ball goes exactly as Bullet takes it.
    const clear = bullet.findIndex((s) => s.p[0] > 2 + R);
    expect(clear).toBeGreaterThan(0);
    // It does ride the edge: its centre is past the drop while the corner still holds it up.
    expect(bullet.some((s) => s.p[0] > 2.03 && s.p[1] > R - 0.01)).toBe(true);
    expect(smoothed.slice(0, clear)).toEqual(bullet.slice(0, clear));
    // Off the side of a mesh, likewise.
    const off = { at: [1.3, R, 1.5] as V, velocity: [0, 0, 3] as V, spin: [3 / R, 0, 0] as V, seconds: 0.5 };
    expect(run(cells(1), true, off)).toEqual(run(cells(1), false, off));
  });

  it('a box resting across a diagonal stays put', () => {
    const path = run(cells(2), true, { at: [1, 0.25, 1], seconds: 2, box: true });
    const end = path.at(-1)!;
    expect(Math.hypot(...end.v)).toBeLessThan(1e-3);
    expect(Math.hypot(end.p[0] - 1, end.p[2] - 1)).toBeLessThan(1e-3);
    expect(end.turn).toBeLessThan(1e-3);
  });
});
