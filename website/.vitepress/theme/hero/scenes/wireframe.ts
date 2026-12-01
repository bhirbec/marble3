import { Box3, BoxGeometry, BufferGeometry, DynamicDrawUsage, EdgesGeometry, Float32BufferAttribute, IcosahedronGeometry, LineBasicMaterial, LineSegments, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';

import type { HeroContext, HeroScene, Phys } from '../core';
import { Bin, fitDistance, rng } from '../kit';

/* Wireframe: debug draw. A test rig as a physics debugger shows it: spheres, boxes and hulls drop
   from a spawner down three ramps past a turning paddle, each with its bounding box, its velocity
   and the path it took, and a cross wherever two bodies touch. Every line is the simulation's data. */

const MAX = 14;
const TRAIL = 30;
const PADDLE = new Vector3(2.5, -1.3, 0);
const SPAWN = new Vector3(-3.1, 6.3, 0);
/** [width, height, depth], [x, y, z], tilt round z in degrees. */
const RIG: [number[], number[], number][] = [
  [[4.6, 0.18, 1.7], [-1.5, 4.4, 0], -15],
  [[4.6, 0.18, 1.7], [1.7, 2.5, 0], 15],
  [[4.6, 0.18, 1.7], [-1.5, 0.6, 0], -15],
  [[9.5, 0.18, 3.2], [0.4, -3, 0], 0],
];

const circles = (radius: number) => {
  const points: number[] = [];
  for (let plane = 0; plane < 3; plane++) {
    for (let i = 0; i < 28; i++) {
      for (const a of [(i / 28) * Math.PI * 2, ((i + 1) / 28) * Math.PI * 2]) {
        const [c, s] = [Math.cos(a) * radius, Math.sin(a) * radius];
        points.push(...(plane === 0 ? [c, s, 0] : plane === 1 ? [c, 0, s] : [0, c, s]));
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  return geometry;
};

/** A line list rewritten every frame. */
const live = (vertices: number, material: LineBasicMaterial, colours = false) => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices * 3, 3).setUsage(DynamicDrawUsage));
  if (colours) geometry.setAttribute('color', new Float32BufferAttribute(vertices * 4, 4).setUsage(DynamicDrawUsage));
  const lines = new LineSegments(geometry, material);
  lines.frustumCulled = false;
  return { lines, geometry, position: geometry.attributes.position.array as Float32Array, colour: colours ? (geometry.attributes.color.array as Float32Array) : undefined };
};

type Body = { mesh: LineSegments; entity?: InstanceType<Phys['PhysicEntity']>; kind: number; trail: Float32Array; length: number };

export const mount = (ctx: HeroContext): HeroScene => {
  const { renderer } = ctx;
  const bin = new Bin();
  const scene = new Scene();
  const random = rng(5);
  const camera = new PerspectiveCamera(30, 1, 0.5, 200);
  const max = ctx.coarse ? 10 : MAX;

  const line = (transparent = false) => bin.add(new LineBasicMaterial({ transparent }));
  const ink = { rig: line(), body: line(), dim: line(true), velocity: line(), hit: line(), trail: bin.add(new LineBasicMaterial({ transparent: true, vertexColors: true })) };
  ink.dim.opacity = 0.55;

  const boxEdges = (w: number, h: number, d: number) => {
    const box = new BoxGeometry(w, h, d);
    const edges = bin.add(new EdgesGeometry(box));
    box.dispose();
    return edges;
  };
  const rig = RIG.map(([size, at, tilt]) => {
    const mesh = new LineSegments(boxEdges(size[0], size[1], size[2]), ink.rig);
    mesh.position.set(at[0], at[1], at[2]);
    mesh.rotation.z = (tilt * Math.PI) / 180;
    scene.add(mesh);
    return { size, mesh };
  });
  // The paddle: two planks crossed on one axle, turned by the scene rather than by the solver.
  const blades = [0, Math.PI / 2].map((offset) => {
    const mesh = new LineSegments(boxEdges(2.7, 0.16, 1.5), ink.rig);
    mesh.position.copy(PADDLE);
    scene.add(mesh);
    return { mesh, offset, entity: undefined as InstanceType<Phys['PhysicEntity']> | undefined };
  });
  const spawner = new LineSegments(boxEdges(1.3, 1.3, 1.3), ink.dim);
  spawner.position.copy(SPAWN);
  scene.add(spawner);

  const icosahedron = new IcosahedronGeometry(0.4, 0);
  const shapes = [bin.add(circles(0.33)), boxEdges(0.56, 0.56, 0.56), bin.add(new EdgesGeometry(icosahedron))];
  const bodies: Body[] = [];
  let made = 0;
  const body = (x: number, y: number, z: number) => {
    const kind = [0, 0, 1, 0, 2][made++ % 5];
    const mesh = new LineSegments(shapes[kind], ink.body);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    const b: Body = { mesh, kind, trail: new Float32Array(TRAIL * 3), length: 0 };
    bodies.push(b);
    return b;
  };
  // The first frame: three bodies queued under the spawner.
  for (let i = 0; i < 3; i++) body(SPAWN.x + (i - 1) * 0.95, SPAWN.y - 1.5, 0);

  const boxes = live(MAX * 24, ink.dim);
  const arrows = live(MAX * 2, ink.velocity);
  const trails = live(MAX * (TRAIL - 1) * 2, ink.trail, true);
  const crosses = live(64 * 6, ink.hit);
  for (const l of [boxes, arrows, trails, crosses]) {
    bin.add(l.geometry);
    l.geometry.setDrawRange(0, 0);
    scene.add(l.lines);
  }

  const paint = () => {
    ink.rig.color.set(ctx.css('--m3-s1', '#6dffb0'));
    ink.body.color.set(ctx.css('--m3-s1', '#6dffb0'));
    ink.velocity.color.set(ctx.css('--m3-s2', '#5cd0ff'));
    ink.hit.color.set(ctx.css('--m3-s3', '#ff5c7a'));
    ink.dim.color.set(ctx.css('--m3-s4', '#4c6a5c'));
    ink.trail.color.set(ctx.css('--m3-s6', '#ffe66d'));
  };
  paint();

  let world: InstanceType<Phys['World']> | undefined;
  let api: Phys | undefined;
  let gone = false;
  const options = { mass: 1, friction: 0.5, restitution: 0.35, damping: [0.02, 0.05] as [number, number] };
  const embody = (b: Body) => {
    const { bullet, convexHullShape } = api!;
    const half = new bullet.btVector3(0.28, 0.28, 0.28);
    const shape = b.kind === 0 ? new bullet.btSphereShape(0.33) : b.kind === 1 ? new bullet.btBoxShape(half) : convexHullShape(icosahedron);
    bullet.destroy(half);
    // Only a sphere rolls: the others need a slippery face to come down a ramp at all.
    b.entity = world!.body(shape, b.mesh, { ...options, friction: b.kind === 0 ? 0.5 : 0.06 });
    world!.spin(b.entity, (random() - 0.5) * 5, (random() - 0.5) * 5, (random() - 0.5) * 5);
  };
  if (!ctx.still) {
    void ctx.physics().then((phys) => {
      if (gone) return;
      api = phys;
      world = new phys.World(scene);
      for (const r of rig) world.box(r.size[0], r.size[1], r.size[2], r.mesh, { friction: 0.5, restitution: 0.4 });
      for (const b of blades) b.entity = world.box(2.7, 0.16, 1.5, b.mesh, { kinematic: true, friction: 0.6, restitution: 0.3 });
      // Unseen walls keep the bodies on the ramps.
      for (const z of [-1.05, 1.05]) world.place(world.box(12, 12, 0.3, undefined, { friction: 0 }), 0, 2.4, z);
      for (const b of bodies) embody(b);
    });
  }

  const bounds = new Box3();
  const turn = new Quaternion();
  const axis = new Vector3(0, 0, 1);
  const contacts: number[] = [];
  let since = 0;
  let aspect = 1;
  let told = 0;
  return {
    resize(width, height) {
      aspect = width / height;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    paint,
    frame(dt, time) {
      for (const b of blades) {
        turn.setFromAxisAngle(axis, -time * 1.5 + b.offset);
        if (b.entity && world) world.place(b.entity, PADDLE.x, PADDLE.y, PADDLE.z, turn.x, turn.y, turn.z, turn.w);
        else b.mesh.quaternion.copy(turn);
      }
      spawner.rotation.y = time * 0.4;

      let [nb, nv, nt, nc] = [0, 0, 0, 0];
      if (world) {
        since += dt;
        if (since > 0.85 && bodies.length < max) {
          since = 0;
          embody(body(SPAWN.x + (random() - 0.5) * 0.4, SPAWN.y, (random() - 0.5) * 0.5));
        }
        world.step(dt);
        for (const b of [...bodies]) {
          if (b.entity!.three.position.y > -8) continue;
          world.remove(b.entity!);
          bodies.splice(bodies.indexOf(b), 1);
        }

        for (const b of bodies) {
          const node = b.entity!.three;
          node.updateMatrixWorld();
          bounds.setFromObject(node);
          const { min: lo, max: hi } = bounds;
          for (let e = 0; e < 12; e++) {
            // Edge e runs along one axis; its other two coordinates pick one of four corners.
            const [along, u, v] = [e >> 2, (e >> 2) === 0 ? 1 : 0, (e >> 2) === 2 ? 1 : 2];
            for (const end of [lo, hi]) {
              const p = [0, 0, 0];
              p[along] = end.getComponent(along);
              p[u] = (e & 1 ? hi : lo).getComponent(u);
              p[v] = (e & 2 ? hi : lo).getComponent(v);
              boxes.position.set(p, nb);
              nb += 3;
            }
          }
          const p = node.position;
          const velocity = b.entity!.body.getLinearVelocity();
          arrows.position.set([p.x, p.y, p.z, p.x + velocity.x() * 0.22, p.y + velocity.y() * 0.22, p.z + velocity.z() * 0.22], nv);
          nv += 6;

          b.trail.copyWithin(3, 0, (TRAIL - 1) * 3);
          b.trail.set([p.x, p.y, p.z]);
          b.length = Math.min(b.length + 1, TRAIL);
          for (let i = 0; i + 1 < b.length; i++) {
            trails.position.set(b.trail.subarray(i * 3, i * 3 + 6), nt * 3);
            for (const k of [i, i + 1]) trails.colour!.set([1, 1, 1, 1 - k / TRAIL], nt++ * 4);
          }
        }
        world.contacts(contacts);
        for (let i = 0; i + 2 < contacts.length && nc < 64 * 18; i += 3) {
          const [x, y, z] = [contacts[i], contacts[i + 1], contacts[i + 2]];
          crosses.position.set([x - 0.13, y, z, x + 0.13, y, z, x, y - 0.13, z, x, y + 0.13, z, x, y, z - 0.13, x, y, z + 0.13], nc);
          nc += 18;
        }
        if (time - told > 0.5) {
          told = time;
          ctx.readout(`bodies ${world.count} · contacts ${contacts.length / 3} · step ${world.stepMs.toFixed(2)} ms`);
        }
      } else if (!ctx.still) {
        for (const b of bodies) b.mesh.rotation.set(time * 0.8, time * 1.1, 0);
      }
      boxes.geometry.setDrawRange(0, nb / 3);
      arrows.geometry.setDrawRange(0, nv / 3);
      trails.geometry.setDrawRange(0, nt);
      crosses.geometry.setDrawRange(0, nc / 3);
      for (const l of [boxes, arrows, trails, crosses]) l.geometry.attributes.position.needsUpdate = true;
      trails.geometry.attributes.color.needsUpdate = true;

      const sway = Math.sin(time * 0.17) * 0.34;
      const distance = fitDistance(camera, aspect > 1 ? 6.3 : 6.9, aspect);
      camera.position.set(Math.sin(0.42 + sway) * distance, 1.7 + distance * 0.2, Math.cos(0.42 + sway) * distance);
      camera.lookAt(0, 1.7, 0);
      renderer.render(scene, camera);
    },
    dispose() {
      gone = true;
      world?.dispose();
      icosahedron.dispose();
      bin.dispose();
    },
  };
};
