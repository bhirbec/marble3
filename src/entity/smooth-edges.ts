import * as bullet from '../bullet';

/* Bullet 2.82 collides a shape over one triangle of a mesh with its neighbours' shared edges too, at a
   normal tilted from the surface (SphereTriangleDetector takes centre − nearest edge point), so a ball
   landing or rolling across a flat mesh is thrown sideways or hops. EdgeSmoother moves a contact on an
   edge or vertex where the faces meet within `maxAngle` onto the face under the other body's centre, as
   if that face were a plane: its normal and, for a sphere, both points (a rolling ball's surface ahead of
   its centre moves into an off-centre contact, so the normal alone still lets it hop). Edges the mesh
   ends at and sharper folds keep Bullet's contact: they are real. Bullet's own remedy,
   btAdjustInternalEdgeContacts, is not in ammo.js's bindings and moves only the mesh's point. */

const CF_CUSTOM_MATERIAL_CALLBACK = 8;
/** How close to an edge or a vertex, in metres, a contact point counts as on it. */
const ON = 1e-3;

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const along = (a: V, n: V, s: number): V => [a[0] + n[0] * s, a[1] + n[1] * s, a[2] + n[2] * s];
const vec = (v: bullet.btVector3): V => [v.x(), v.y(), v.z()];

/** A rigid transform's origin and rotation, read once, to move points between world and body frames. */
function frame(t: bullet.btTransform) {
  const [o, q] = [t.getOrigin(), t.getRotation()];
  const origin: V = [o.x(), o.y(), o.z()];
  const [x, y, z, w] = [q.x(), q.y(), q.z(), q.w()];
  const turn = (p: V, s: number): V => {
    const u: V = [x * s, y * s, z * s];
    const t2 = cross(u, p).map((c) => 2 * c) as V;
    const c2 = cross(u, t2);
    return [p[0] + w * t2[0] + c2[0], p[1] + w * t2[1] + c2[1], p[2] + w * t2[2] + c2[2]];
  };
  return {
    toLocal: (p: V) => turn(sub(p, origin), -1),
    toWorld: (p: V) => along(turn(p, 1), origin, 1),
    turn: (p: V) => turn(p, 1),
  };
}

/** The squared distance from p to the triangle a b c, and the barycentric weights of its closest point (Ericson, 5.1.5). */
function closest(p: V, a: V, b: V, c: V) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  let [u, v, w] = [1, 0, 0];
  if (d1 <= 0 && d2 <= 0) [u, v, w] = [1, 0, 0];
  else {
    const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
    const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) [u, v, w] = [0, 1, 0];
    else if (d6 >= 0 && d5 <= d6) [u, v, w] = [0, 0, 1];
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) { const t = d1 / (d1 - d3); [u, v, w] = [1 - t, t, 0]; }
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) { const t = d2 / (d2 - d6); [u, v, w] = [1 - t, 0, t]; }
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const t = (d4 - d3) / (d4 - d3 + (d5 - d6)); [u, v, w] = [0, 1 - t, t]; }
    else { const s = 1 / (va + vb + vc); [v, w] = [vb * s, vc * s]; u = 1 - v - w; }
  }
  const q: V = [a[0] * u + b[0] * v + c[0] * w, a[1] * u + b[1] * v + c[1] * w, a[2] * u + b[2] * v + c[2] * w];
  const d = sub(p, q);
  return { distance2: dot(d, d), weights: [u, v, w] as V };
}

export class EdgeSmoother {
  private corners: V[] = [];
  private ids: number[] = [];
  private normals: V[] = [];
  /** How many triangles use each edge, by its welded corners. */
  private uses = new Map<string, number>();
  private grid = new Map<string, number[]>();
  private cell: number;
  private cosMax: number;

  /** `triangles`: nine numbers per triangle, in the frame of the body the mesh is its shape of. */
  constructor(triangles: ArrayLike<number>, maxAngle: number) {
    this.cosMax = Math.cos((maxAngle * Math.PI) / 180);
    const welded = new Map<string, number>();
    let size = 0;
    for (let i = 0; i + 8 < triangles.length; i += 9) {
      const tri: V[] = [0, 3, 6].map((k) => [triangles[i + k], triangles[i + k + 1], triangles[i + k + 2]]);
      const n = cross(sub(tri[1], tri[0]), sub(tri[2], tri[0]));
      const length = Math.hypot(...n);
      if (length < 1e-12) continue;
      this.corners.push(...tri);
      this.normals.push(n.map((c) => c / length) as V);
      for (const p of tri) {
        const key = p.map((c) => Math.round(c * 1e4)).join(',');
        if (!welded.has(key)) welded.set(key, welded.size);
        this.ids.push(welded.get(key)!);
      }
      size += Math.max(...[0, 1, 2].map((k) => Math.max(...tri.map((p) => p[k])) - Math.min(...tri.map((p) => p[k]))));
    }
    const count = this.normals.length;
    for (let t = 0; t < count; t += 1) for (const key of this.edges(t)) this.uses.set(key, (this.uses.get(key) ?? 0) + 1);
    this.cell = Math.max(size / Math.max(1, count), 1e-3);
    for (let t = 0; t < count; t += 1) {
      const tri = this.corners.slice(3 * t, 3 * t + 3);
      const [lo, hi] = [0, 1].map((m) => [0, 1, 2].map((k) => Math.floor(((m ? Math.max : Math.min)(...tri.map((p) => p[k])) + (m ? ON : -ON)) / this.cell)));
      for (let i = lo[0]; i <= hi[0]; i += 1)
        for (let j = lo[1]; j <= hi[1]; j += 1)
          for (let k = lo[2]; k <= hi[2]; k += 1) {
            const key = `${i},${j},${k}`;
            const list = this.grid.get(key);
            if (list) list.push(t);
            else this.grid.set(key, [t]);
          }
    }
  }

  private edges(t: number) {
    const [a, b, c] = this.ids.slice(3 * t, 3 * t + 3);
    return [[a, b], [b, c], [c, a]].map(([p, q]) => (p < q ? `${p},${q}` : `${q},${p}`));
  }

  private tri(t: number) {
    return this.corners.slice(3 * t, 3 * t + 3) as [V, V, V];
  }

  /**
   * Rewrites `cp`, a contact between the mesh (on side A when `meshIsA`) and `other`, when it is on an
   * edge or vertex the faces meet smoothly at. `radius` is the other body's when it is a sphere.
   */
  correct(cp: bullet.btManifoldPoint, meshIsA: boolean, mesh: bullet.btCollisionObject, other: bullet.btCollisionObject, radius: number | undefined) {
    const meshFrame = frame(mesh.getWorldTransform());
    const otherFrame = frame(other.getWorldTransform());
    const onMesh = vec(meshIsA ? cp.getPositionWorldOnA() : cp.getPositionWorldOnB());
    const p = meshFrame.toLocal(onMesh);
    const near = (this.grid.get(p.map((c) => Math.floor(c / this.cell)).join(',')) ?? []).filter((t) => closest(p, ...this.tri(t)).distance2 < ON * ON);
    if (near.length < 2) return;
    // An edge only one triangle has is where the mesh ends: the ball should feel it.
    for (const t of near) {
      const [a, b, c] = this.tri(t);
      const keys = this.edges(t);
      const segments: Array<[V, V]> = [[a, b], [b, c], [c, a]];
      for (let e = 0; e < 3; e += 1) {
        const [s, f] = segments[e];
        const d = sub(f, s);
        const along2 = Math.min(1, Math.max(0, dot(sub(p, s), d) / dot(d, d)));
        const off = sub(p, along(s, d, along2));
        if (dot(off, off) < ON * ON && this.uses.get(keys[e]) === 1) return;
      }
    }
    const c = meshFrame.toLocal(otherFrame.toWorld([0, 0, 0]));
    const facing = near.map((t) => {
      const n = this.normals[t];
      return dot(sub(c, this.tri(t)[0]), n) < 0 ? (n.map((x) => -x) as V) : n;
    });
    for (let i = 0; i < near.length; i += 1) for (let j = i + 1; j < near.length; j += 1) if (dot(facing[i], facing[j]) < this.cosMax) return;
    // The face under the centre; failing that, the nearest to it.
    let best = -1;
    let bestScore = Infinity;
    near.forEach((t, i) => {
      const [a] = this.tri(t);
      const height = dot(sub(c, a), facing[i]);
      const under = closest(along(c, facing[i], -height), ...this.tri(t)).distance2 < 1e-12;
      const score = under ? Math.abs(height) : 1e6 + closest(c, ...this.tri(t)).distance2;
      if (score < bestScore) [best, bestScore] = [i, score];
    });
    const n = facing[best];
    const a = this.tri(near[best])[0];
    const nWorld = meshFrame.turn(n);
    const otherWorld = otherFrame.toWorld([0, 0, 0]);
    let onOther: V;
    let onFace: V;
    if (radius !== undefined) {
      const height = dot(sub(c, a), n);
      onOther = along(otherWorld, nWorld, -radius);
      onFace = along(otherWorld, nWorld, -height);
    } else {
      onOther = vec(meshIsA ? cp.getPositionWorldOnB() : cp.getPositionWorldOnA());
      const height = dot(sub(meshFrame.toLocal(onOther), a), n);
      onFace = along(onOther, nWorld, -height);
    }
    const set = (point: V, local: V, onA: boolean) => {
      scratch.setValue(...point);
      if (onA) cp.set_m_positionWorldOnA(scratch);
      else cp.set_m_positionWorldOnB(scratch);
      scratch.setValue(...local);
      if (onA) cp.set_m_localPointA(scratch);
      else cp.set_m_localPointB(scratch);
    };
    // Bullet's normal points from B to A, and re-reads each point from its body-local copy.
    scratch.setValue(...((meshIsA ? nWorld.map((x) => -x) : nWorld) as V));
    cp.set_m_normalWorldOnB(scratch);
    set(onFace, meshFrame.toLocal(onFace), meshIsA);
    set(onOther, otherFrame.toLocal(onOther), !meshIsA);
  }
}

const scratch = new bullet.btVector3(0, 0, 0);
/** Collision object pointer → sphere radius, for the shapes whose surface point is known from their centre. */
const spheres = new Map<number, number>();
/** Collision object pointer → the smoother of the mesh that body is. */
const meshes = new Map<number, { body: bullet.btCollisionObject; smoother: EdgeSmoother }>();
let callback = 0;

export const rememberSphere = (body: bullet.btCollisionObject, radius: number) => spheres.set(bullet.getPointer(body), radius);
export const forgetSphere = (body: bullet.btCollisionObject) => spheres.delete(bullet.getPointer(body));

function onContactAdded(cpPtr: number, wrap0: number, _part0: number, _index0: number, wrap1: number) {
  const [w0, w1] = [wrap0, wrap1].map((ptr) => bullet.wrapPointer(ptr, bullet.btCollisionObjectWrapper) as bullet.btCollisionObjectWrapper);
  const [o0, o1] = [w0, w1].map((w) => w.getCollisionObject());
  const meshIsA = meshes.has(bullet.getPointer(o0));
  const mesh = meshes.get(bullet.getPointer(meshIsA ? o0 : o1));
  if (!mesh) return 0;
  const other = meshIsA ? o1 : o0;
  mesh.smoother.correct(bullet.wrapPointer(cpPtr, bullet.btManifoldPoint), meshIsA, mesh.body, other, spheres.get(bullet.getPointer(other)));
  return 0;
}

/**
 * Turns smoothing on for `body` in `world`. The contact-added callback is one for the whole WASM
 * instance, so this replaces any other a program has set.
 */
export function smoothEdges(world: bullet.btDiscreteDynamicsWorld, body: bullet.btCollisionObject, smoother: EdgeSmoother) {
  body.setCollisionFlags(body.getCollisionFlags() | CF_CUSTOM_MATERIAL_CALLBACK);
  meshes.set(bullet.getPointer(body), { body, smoother });
  // A WASM function-table slot is never given back, so the callback is made once.
  if (!callback) callback = bullet.addFunction(onContactAdded, 'iiiiiiii');
  world.setContactAddedCallback(callback);
}

export function stopSmoothing(body: bullet.btCollisionObject) {
  body.setCollisionFlags(body.getCollisionFlags() & ~CF_CUSTOM_MATERIAL_CALLBACK);
  meshes.delete(bullet.getPointer(body));
}
