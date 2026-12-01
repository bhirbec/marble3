import { AmbientLight, Box3, BoxGeometry, CylinderGeometry, DirectionalLight, Mesh, MeshLambertMaterial, MeshToonMaterial, OrthographicCamera, PCFShadowMap, PlaneGeometry, Scene, ShadowMaterial, SphereGeometry, Vector3 } from 'three';

import type { HeroContext, HeroScene, Phys } from '../core';
import { Bin, frameOrtho, rng, twoTone } from '../kit';

/* Flat: three steps. Marbles drop from a spout, hop down three colour blocks and gather in a
   tray, the oldest making room. Orthographic, two tones a face and hard shadows, so it reads as a
   flat illustration that happens to obey gravity. */

const [RUN, RISE, DEPTH, R] = [2.2, 1.3, 2.6, 0.42];
const SPOUT = new Vector3(-2.55, 3 * RISE + 2.3, 0);
const TRAY_X = 1.5 * RUN;
const BOUNDS = new Box3(new Vector3(-3.6, 0, -1.5), new Vector3(TRAY_X + 3, 7.4, 1.5));
/* Lambert divides by π: the ambient puts a face in shadow at 0.62 of its colour, and the sun
   brings a top face to 1 and a front face to 0.83. */
const [AMBIENT, SUN] = [1.948, 1.467];

type Marble = { mesh: Mesh; entity?: InstanceType<Phys['PhysicEntity']>; leaving: number };

export const mount = (ctx: HeroContext): HeroScene => {
  const { renderer } = ctx;
  const bin = new Bin();
  const scene = new Scene();
  const random = rng(33);
  const max = ctx.coarse ? 8 : 11;

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  camera.position.set(0.5, 0.55, 1).normalize().multiplyScalar(40).add(new Vector3(1.4, 3, 0));
  camera.lookAt(1.4, 3, 0);

  scene.add(new AmbientLight(0xffffff, AMBIENT));
  const sun = new DirectionalLight(0xffffff, SUN);
  sun.position.set(-4, 9, 5).add(new Vector3(1.4, 0, 0));
  sun.target.position.set(1.4, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(ctx.coarse ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 });
  sun.shadow.bias = -0.0006;
  scene.add(sun, sun.target);
  bin.add(sun);

  const flat = () => bin.add(new MeshLambertMaterial());
  const ramp = bin.add(twoTone());
  const toon = () => bin.add(new MeshToonMaterial({ gradientMap: ramp }));
  const tones = { step: [flat(), flat(), flat()], tray: flat(), spout: flat(), marble: [toon(), toon(), toon()] };
  const ground = bin.add(new ShadowMaterial({ opacity: 0.2 }));

  const solid = (geometry: BoxGeometry | CylinderGeometry, material: MeshLambertMaterial, x: number, y: number, z = 0) => {
    const mesh = new Mesh(bin.add(geometry), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  // Three blocks side by side, each one rise lower than the last.
  const steps = [0, 1, 2].map((i) => {
    const height = (3 - i) * RISE;
    return { height, mesh: solid(new BoxGeometry(RUN, height, DEPTH), tones.step[i], (i - 1) * RUN, height / 2) };
  });
  const wall = 0.24;
  const tray = [
    { size: [2.6 + wall, 0.2, DEPTH + 2 * wall], at: [TRAY_X + 1.3 + wall / 2, 0.1, 0] },
    { size: [wall, 0.9, DEPTH + 2 * wall], at: [TRAY_X + 2.6 + wall / 2, 0.45, 0] },
    { size: [2.6, 0.9, wall], at: [TRAY_X + 1.3, 0.45, DEPTH / 2 + wall / 2] },
    { size: [2.6, 0.9, wall], at: [TRAY_X + 1.3, 0.45, -DEPTH / 2 - wall / 2] },
  ].map(({ size, at }) => ({ size, mesh: solid(new BoxGeometry(size[0], size[1], size[2]), tones.tray, at[0], at[1], at[2]) }));
  solid(new CylinderGeometry(0.62, 0.62, 1.5, 40), tones.spout, SPOUT.x, SPOUT.y + 0.9);

  const floor = new Mesh(bin.add(new PlaneGeometry(60, 60)), ground);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const ball = bin.add(new SphereGeometry(R, 32, 20));
  const marbles: Marble[] = [];
  let made = 0;
  const marble = (x: number, y: number, z: number) => {
    const mesh = new Mesh(ball, tones.marble[made++ % 3]);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    const m: Marble = { mesh, leaving: -1 };
    marbles.push(m);
    return m;
  };
  // The first frame: one marble in the spout's mouth and two already home.
  marble(SPOUT.x, SPOUT.y, 0);
  marble(TRAY_X + 1.7, 0.2 + R, 0.5);
  marble(TRAY_X + 0.8, 0.2 + R, -0.6);

  let world: InstanceType<Phys['World']> | undefined;
  let gone = false;
  const bouncy = { mass: 1, friction: 0.35, restitution: 0.74, damping: [0, 0.02] as [number, number] };
  if (!ctx.still) {
    void ctx.physics().then(({ World }) => {
      if (gone) return;
      world = new World(scene);
      for (const s of steps) world.box(RUN, s.height, DEPTH, s.mesh, { restitution: 0.9, friction: 0.4 });
      for (const t of tray) world.box(t.size[0], t.size[1], t.size[2], t.mesh, { restitution: 0.4, friction: 0.6 });
      world.place(world.box(80, 1, 80, undefined, { restitution: 0.5, friction: 0.6 }), 0, -0.5, 0);
      for (const m of marbles) m.entity = world.sphere(R, m.mesh, bouncy);
    });
  }

  let since = 0.5;
  let told = 0;
  const paint = () => {
    tones.step.forEach((m, i) => m.color.set(ctx.css(`--m3-s${i + 1}`, ['#1f3fd6', '#f04a2c', '#ffc531'][i])));
    tones.tray.color.set(ctx.css('--m3-s4', '#12b28a'));
    tones.spout.color.set(ctx.css('--m3-s5', '#14151a'));
    tones.marble.forEach((m, i) => m.color.set(ctx.css(`--m3-s${[5, 6, 2][i]}`, '#14151a')));
    ground.color.set(ctx.css('--m3-shadow', '#14151a'));
  };
  paint();

  return {
    resize(width, height) {
      frameOrtho(camera, BOUNDS, width / height, 1.06);
    },
    paint,
    frame(dt, time) {
      if (world) {
        since += dt;
        if (since > 0.95) {
          since = 0;
          const m = marble(SPOUT.x, SPOUT.y, (random() - 0.5) * 0.5);
          m.entity = world.sphere(R, m.mesh, bouncy);
          world.velocity(m.entity, 1.45 + random() * 0.35, 0, (random() - 0.5) * 0.3);
        }
        world.step(dt);
        const staying = marbles.filter((m) => m.leaving < 0);
        staying.forEach((m, i) => {
          const p = m.mesh.parent!.position;
          if (i < staying.length - max || p.y < -3 || Math.abs(p.x) > 16 || Math.abs(p.z) > 12) m.leaving = 0;
        });
        for (const m of [...marbles]) {
          if (m.leaving < 0) continue;
          m.leaving += dt;
          m.mesh.scale.setScalar(Math.max(0.001, 1 - m.leaving / 0.25));
          if (m.leaving < 0.25) continue;
          world.remove(m.entity!);
          marbles.splice(marbles.indexOf(m), 1);
        }
        if (time - told > 0.5) {
          told = time;
          ctx.readout(`${world.count} bodies · Bullet step ${world.stepMs.toFixed(1)} ms`);
        }
      } else if (!ctx.still) {
        // Until the physics lands, the marble in the spout waits its turn.
        marbles[0].mesh.position.y = SPOUT.y + Math.sin(time * 4) * 0.06;
      }
      renderer.render(scene, camera);
    },
    dispose() {
      gone = true;
      world?.dispose();
      bin.dispose();
    },
  };
};
