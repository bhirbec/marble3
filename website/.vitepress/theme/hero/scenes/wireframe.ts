import { AmbientLight, Box3, BoxGeometry, BufferGeometry, Color, DirectionalLight, DynamicDrawUsage, EdgesGeometry, Float32BufferAttribute, Fog, Group, IcosahedronGeometry, LineBasicMaterial, LineSegments, Mesh, MeshLambertMaterial, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, ShadowMaterial, Vector3, type Object3D } from 'three';

import type { HeroContext, HeroScene, Phys } from '../core';
import { Bin, fitDistance, rng } from '../kit';

/* Wireframe: debug draw. A test rig as a physics debugger shows it, on a ground grid that runs to
   the horizon: spheres, boxes and hulls drop from a spawner down three ramps past a turning
   paddle, each with its bounding box, its velocity and the path it took, and a cross wherever two
   bodies touch. The rig, the boxes and the hulls are solid under their edges and cast shadows, so
   the lines have volume to sit on; every line drawn over them is the simulation's data. */

const MAX = 14;
const TRAIL = 30;
const GROUND = -3.1;
const PADDLE = new Vector3(2.5, -1.2, 0);
const SPAWN = new Vector3(-3.1, 6.3, 0);
/** [width, height, depth], [x, y, z], tilt round z in degrees. */
const RIG: [number[], number[], number][] = [
  [[4.6, 0.18, 1.7], [-1.5, 4.4, 0], -15],
  [[4.6, 0.18, 1.7], [1.7, 2.5, 0], 15],
  [[4.6, 0.18, 1.7], [-1.5, 0.6, 0], -15],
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

// One-unit squares out to `half`: the fog takes the far ones, which is what reads as distance.
const grid = (half: number) => {
  const points: number[] = [];
  for (let i = -half; i <= half; i++) points.push(i, 0, -half, i, 0, half, -half, 0, i, half, 0, i);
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

type Body = { node: Object3D; entity?: InstanceType<Phys['PhysicEntity']>; kind: number; trail: Float32Array; length: number };

export const mount = (ctx: HeroContext): HeroScene => {
  const { renderer } = ctx;
  const bin = new Bin();
  const scene = new Scene();
  const haze = new Fog(0x000000, 16, 46);
  scene.fog = haze;
  const random = rng(5);
  const camera = new PerspectiveCamera(36, 1, 0.5, 200);
  const max = ctx.coarse ? 10 : MAX;

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  // Lambert divides by π: a face in shadow keeps 0.55 of its colour, one square to the sun all of it.
  scene.add(new AmbientLight(0xffffff, 0.55 * Math.PI));
  const sun = new DirectionalLight(0xffffff, 0.55 * Math.PI);
  sun.position.set(-6, 14, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(ctx.coarse ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 12, bottom: -8, near: 1, far: 40 });
  sun.shadow.bias = -0.0005;
  sun.shadow.radius = 3;
  scene.add(sun);
  bin.add(sun);

  const line = (transparent = false) => bin.add(new LineBasicMaterial({ transparent }));
  const ink = { rig: line(), body: line(), dim: line(true), ground: line(true), velocity: line(), hit: line(), trail: bin.add(new LineBasicMaterial({ transparent: true, vertexColors: true, fog: false })) };
  ink.dim.opacity = 0.55;
  ink.ground.opacity = 0.6;
  // Faces sit a little behind their own edges, or the two fight for the same depth.
  const face = () => bin.add(new MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  const fill = { rig: face(), body: face() };
  const shade = bin.add(new ShadowMaterial({ opacity: 0.3 }));

  const floor = new Mesh(bin.add(new PlaneGeometry(120, 120)), shade);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = GROUND;
  floor.receiveShadow = true;
  const ground = new LineSegments(bin.add(grid(40)), ink.ground);
  ground.position.y = GROUND + 0.005;
  scene.add(floor, ground);

  /** A shape and its edges, made once and shared by every body of that shape. */
  const shape = (geometry: BufferGeometry) => ({ geometry: bin.add(geometry), edges: bin.add(new EdgesGeometry(geometry)) });
  /** A solid with its edges drawn on it, or the edges alone. */
  const solid = ({ geometry, edges }: ReturnType<typeof shape>, material: MeshLambertMaterial | null, edge: LineBasicMaterial) => {
    const node = new Group();
    node.add(new LineSegments(edges, edge));
    if (!material) return node;
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return node.add(mesh);
  };
  const ramp = shape(new BoxGeometry(RIG[0][0][0], RIG[0][0][1], RIG[0][0][2]));
  const rig = RIG.map(([size, at, tilt]) => {
    const node = solid(ramp, fill.rig, ink.rig);
    node.position.set(at[0], at[1], at[2]);
    node.rotation.z = (tilt * Math.PI) / 180;
    scene.add(node);
    return { size, node };
  });
  // The paddle: two planks crossed on one axle, turned by the scene rather than by the solver.
  const plank = shape(new BoxGeometry(2.7, 0.16, 1.5));
  const blades = [0, Math.PI / 2].map((offset) => {
    const node = solid(plank, fill.rig, ink.rig);
    node.position.copy(PADDLE);
    scene.add(node);
    return { node, offset, entity: undefined as InstanceType<Phys['PhysicEntity']> | undefined };
  });
  const spawner = solid(shape(new BoxGeometry(1.3, 1.3, 1.3)), null, ink.dim);
  spawner.position.copy(SPAWN);
  scene.add(spawner);

  // A sphere stays three circles: the boxes and the hulls are the solid ones.
  const hull = shape(new IcosahedronGeometry(0.4, 0));
  const crate = shape(new BoxGeometry(0.56, 0.56, 0.56));
  const ball = bin.add(circles(0.33));
  const bodies: Body[] = [];
  let made = 0;
  const body = (x: number, y: number, z: number) => {
    const kind = [0, 1, 0, 2, 0][made++ % 5];
    const node = kind === 0 ? new Group().add(new LineSegments(ball, ink.body)) : solid(kind === 1 ? crate : hull, fill.body, ink.body);
    node.position.set(x, y, z);
    scene.add(node);
    const b: Body = { node, kind, trail: new Float32Array(TRAIL * 3), length: 0 };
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
    const paper = new Color(ctx.css('--vp-c-bg-alt', '#0e1512'));
    haze.color.copy(paper);
    ink.rig.color.set(ctx.css('--m3-s1', '#6dffb0'));
    ink.body.color.set(ctx.css('--m3-s1', '#6dffb0'));
    ink.velocity.color.set(ctx.css('--m3-s2', '#5cd0ff'));
    ink.hit.color.set(ctx.css('--m3-s3', '#ff5c7a'));
    ink.dim.color.set(ctx.css('--m3-s4', '#4c6a5c'));
    ink.ground.color.set(ctx.css('--m3-s4', '#4c6a5c'));
    ink.trail.color.set(ctx.css('--m3-s6', '#ffe66d'));
    fill.rig.color.set(ctx.css('--m3-s5', '#1c2a24'));
    fill.body.color.set(ctx.css('--m3-s7', '#1f6b49'));
    shade.color.set(ctx.css('--m3-shadow', '#000000'));
    shade.opacity = ctx.dark() ? 0.55 : 0.2;
  };
  paint();

  let world: InstanceType<Phys['World']> | undefined;
  let api: Phys | undefined;
  let gone = false;
  const options = { mass: 1, friction: 0.5, restitution: 0.35, damping: [0.02, 0.05] as [number, number] };
  const embody = (b: Body) => {
    const { bullet, convexHullShape } = api!;
    const half = new bullet.btVector3(0.28, 0.28, 0.28);
    const collider = b.kind === 0 ? new bullet.btSphereShape(0.33) : b.kind === 1 ? new bullet.btBoxShape(half) : convexHullShape(hull.geometry);
    bullet.destroy(half);
    // Only a sphere rolls: the others need a slippery face to come down a ramp at all.
    b.entity = world!.body(collider, b.node, { ...options, friction: b.kind === 0 ? 0.5 : 0.06 });
    world!.spin(b.entity, (random() - 0.5) * 5, (random() - 0.5) * 5, (random() - 0.5) * 5);
  };
  if (!ctx.still) {
    void ctx.physics().then((phys) => {
      if (gone) return;
      api = phys;
      world = new phys.World(scene);
      for (const r of rig) world.box(r.size[0], r.size[1], r.size[2], r.node, { friction: 0.5, restitution: 0.4 });
      for (const b of blades) b.entity = world.box(2.7, 0.16, 1.5, b.node, { kinematic: true, friction: 0.6, restitution: 0.3 });
      world.place(world.box(120, 1, 120, undefined, { friction: 0.6, restitution: 0.3 }), 0, GROUND - 0.5, 0);
      // Unseen walls keep the bodies on the ramps; past the paddle they are free to roll off across the grid.
      for (const z of [-1.05, 1.05]) world.place(world.box(8.6, 7, 0.3, undefined, { friction: 0 }), -0.1, 3.4, z);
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
        else b.node.quaternion.copy(turn);
      }
      spawner.rotation.y = time * 0.4;

      let [nb, nv, nt, nc] = [0, 0, 0, 0];
      if (world) {
        since += dt;
        if (since > 0.85) {
          since = 0;
          embody(body(SPAWN.x + (random() - 0.5) * 0.4, SPAWN.y, (random() - 0.5) * 0.5));
        }
        world.step(dt);
        // The oldest make room for the newest, and any that roll out of sight go at once.
        bodies.forEach((b, i) => {
          const p = b.entity!.three.position;
          if (i >= bodies.length - max && Math.abs(p.x) < 15 && Math.abs(p.z) < 11) return;
          world!.remove(b.entity!);
          b.entity = undefined;
        });
        for (let i = bodies.length - 1; i >= 0; i--) if (!bodies[i].entity) bodies.splice(i, 1);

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
        for (const b of bodies) b.node.rotation.set(time * 0.8, time * 1.1, 0);
      }
      boxes.geometry.setDrawRange(0, nb / 3);
      arrows.geometry.setDrawRange(0, nv / 3);
      trails.geometry.setDrawRange(0, nt);
      crosses.geometry.setDrawRange(0, nc / 3);
      for (const l of [boxes, arrows, trails, crosses]) l.geometry.attributes.position.needsUpdate = true;
      trails.geometry.attributes.color.needsUpdate = true;

      // From a little above, so the grid is seen running away behind the rig.
      const sway = Math.sin(time * 0.17) * 0.3;
      const distance = fitDistance(camera, aspect > 1 ? 6.6 : 7.2, aspect);
      camera.position.set(Math.sin(0.5 + sway) * distance, 3.4 + distance * 0.2, Math.cos(0.5 + sway) * distance);
      camera.lookAt(0.2, 1.3, 0);
      haze.near = distance;
      haze.far = distance + 32;
      renderer.render(scene, camera);
    },
    dispose() {
      gone = true;
      world?.dispose();
      bin.dispose();
    },
  };
};
