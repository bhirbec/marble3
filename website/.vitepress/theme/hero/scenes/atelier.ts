import { Color, CylinderGeometry, DirectionalLight, DoubleSide, HemisphereLight, LatheGeometry, Mesh, MeshDepthMaterial, MeshStandardMaterial, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, RepeatWrapping, RGBADepthPacking, Scene, ShadowMaterial, SphereGeometry, Vector2, Vector3, type BufferGeometry } from 'three';

import type { HeroContext, HeroScene, Phys } from '../core';
import { Bin, fitDistance, painted, rng } from '../kit';

/* Atelier: the well. A dish turned from one block of marble, shaped like a gravity well, and three
   stone marbles circling down it until they drop through the middle and are set on the rim again.
   Their first turns are plain circles; the physics takes each over at the speed it was going. */

const G = 10;
const WELL = 1.1;
const [HOLE, RIM] = [0.62, 4.2];
/** The dish's surface: flat at the rim, falling away as 1/r. */
const height = (r: number) => 0.26 - WELL / r;
const slope = (r: number) => WELL / (r * r);
/** A sliding point's circular-orbit speed at `r`: v² = g r tan(slope). */
const orbitSpeed = (r: number) => Math.sqrt((G * WELL) / r);

const veined = (base: string, vein: string, seed: number) => {
  const { r, g, b } = new Color(vein);
  const ink = (alpha: number) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${alpha})`;
  const texture = painted(1024, (c, s) => {
    const random = rng(seed);
    c.fillStyle = base;
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 18; i++) {
      const [x, y, radius] = [random() * s, random() * s, s * (0.08 + random() * 0.2)];
      const cloud = c.createRadialGradient(x, y, 0, x, y, radius);
      cloud.addColorStop(0, ink(0.05));
      cloud.addColorStop(1, ink(0));
      c.fillStyle = cloud;
      c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    c.lineCap = 'round';
    for (let i = 0; i < 18; i++) {
      let [x, y, a] = [random() * s, random() * s, random() * Math.PI * 2];
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 0; k < 40 + random() * 70; k++) {
        a += (random() - 0.5) * 0.55;
        x += Math.cos(a) * s * 0.012;
        y += Math.sin(a) * s * 0.012;
        c.lineTo(x, y);
      }
      c.strokeStyle = ink(0.14 + random() * 0.42);
      c.lineWidth = s * (0.0012 + random() * random() * 0.006);
      c.stroke();
    }
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
};

// A slab's veins run straight through it: map the texture from above, not round the turning.
const slabUv = (geometry: BufferGeometry, scale = 0.1) => {
  const [position, uv] = [geometry.attributes.position, geometry.attributes.uv];
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) * scale + 0.5 + position.getY(i) * 0.03, position.getZ(i) * scale + 0.5);
  return geometry;
};

type Stone = { mesh: Mesh; radius: number; orbit: number; angle: number; entity?: InstanceType<Phys['PhysicEntity']>; out: number };

export const mount = (ctx: HeroContext): HeroScene => {
  const { renderer } = ctx;
  const bin = new Bin();
  const scene = new Scene();
  const random = rng(3);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const camera = new PerspectiveCamera(26, 1, 0.5, 200);
  const hemisphere = new HemisphereLight(0xffffff, 0xb9b0a0, 1.5);
  const key = new DirectionalLight(0xfff6e8, 2.7);
  key.position.set(-7, 12, 6);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(ctx.coarse ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 2, far: 40 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 5;
  scene.add(hemisphere, key);
  bin.add(key);

  // Hole wall, well, rim and the outside of the drum, turned as one profile.
  const profile = [new Vector2(HOLE, -2.3), new Vector2(HOLE, height(HOLE))];
  for (let i = 1; i <= 26; i++) {
    const r = HOLE + ((RIM - HOLE) * i) / 26;
    profile.push(new Vector2(r, height(r)));
  }
  profile.push(new Vector2(RIM + 0.1, 0.24), new Vector2(RIM + 0.14, 0.3), new Vector2(RIM + 0.34, 0.3), new Vector2(RIM + 0.36, 0.26), new Vector2(RIM + 0.36, -2.3));
  const stone = bin.add(new MeshStandardMaterial({ roughness: 0.42, side: DoubleSide }));
  /* Shadows through a depth material of the scene's own. Left to three's shared one, it keeps the
     last vein map it was shown, and uploads that texture again for the next scene, after this one
     has freed it: 5 MB of GPU memory nothing would release, each time the style is left. */
  const depth = bin.add(new MeshDepthMaterial({ depthPacking: RGBADepthPacking }));
  const dish = new Mesh(bin.add(slabUv(new LatheGeometry(profile, ctx.coarse ? 72 : 112))), stone);
  dish.castShadow = dish.receiveShadow = true;
  dish.customDepthMaterial = depth;
  const plinth = new Mesh(bin.add(slabUv(new CylinderGeometry(RIM + 0.9, RIM + 0.9, 0.36, 96))), stone);
  plinth.position.y = -2.48;
  plinth.castShadow = plinth.receiveShadow = true;
  plinth.customDepthMaterial = depth;
  const ground = bin.add(new ShadowMaterial({ opacity: 0.2 }));
  const floor = new Mesh(bin.add(new PlaneGeometry(80, 80)), ground);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.66;
  floor.receiveShadow = true;
  scene.add(dish, plinth, floor);

  const stones: Stone[] = [0.36, 0.31, 0.27].map((radius, i) => {
    const mesh = new Mesh(bin.add(new SphereGeometry(radius, 48, 32)), bin.add(new MeshStandardMaterial({ roughness: 0.3 })));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = depth;
    scene.add(mesh);
    return { mesh, radius, orbit: [3.5, 2.75, 2.05][i], angle: i * 2.2, out: -1 };
  });

  let maps: ReturnType<typeof veined>[] = [];
  const paint = () => {
    const dark = ctx.dark();
    for (const map of maps) map.dispose();
    // Light: a Carrara dish under nero, siena and verde marbles. Dark: a nero dish, a Carrara marble among them.
    const looks = dark
      ? [['#2e2c29', '#e4ded2'], ['#eeeae1', '#8c877d'], ['#bd8734', '#5c3d12'], ['#3d7566', '#bfe0d4']]
      : [['#f2efe8', '#8f8a80'], ['#1f1d1b', '#cfc9bd'], ['#b9812f', '#5c3d12'], ['#2f5d50', '#b5d8cb']];
    maps = looks.map(([base, vein], i) => veined(base, vein, 11 + i));
    stone.map = maps[0];
    stone.needsUpdate = true;
    stones.forEach((s, i) => {
      const material = s.mesh.material as MeshStandardMaterial;
      material.map = maps[i + 1];
      material.needsUpdate = true;
    });
    hemisphere.intensity = dark ? 1.7 : 2.3;
    key.intensity = dark ? 4.2 : 2.3;
    ground.color.set(ctx.css('--m3-shadow', '#3a3020'));
    ground.opacity = dark ? 0.5 : 0.2;
  };
  paint();

  const radial = new Vector3();
  const turn = new Quaternion();
  // Where a marble of `radius` touching the dish at `r` has its centre.
  const seat = (s: Stone, r: number, angle: number) => {
    const lean = Math.atan(slope(r));
    const centre = r - s.radius * Math.sin(lean);
    s.mesh.position.set(Math.cos(angle) * centre, height(r) + s.radius * Math.cos(lean), Math.sin(angle) * centre);
  };
  for (const s of stones) seat(s, s.orbit, s.angle);

  let world: InstanceType<Phys['World']> | undefined;
  let gone = false;
  const options = { mass: 1, friction: 0.9, restitution: 0.25, damping: [0.03, 0.04] as [number, number] };
  // Sends a marble round the dish from `r`, a little slower than a circle needs, so it spirals in.
  const launch = (s: Stone, r: number, angle: number) => {
    const v = orbitSpeed(r) * 0.94;
    const lean = Math.atan(slope(r));
    const centre = r - s.radius * Math.sin(lean);
    world!.place(s.entity!, Math.cos(angle) * centre, height(r) + s.radius * Math.cos(lean), Math.sin(angle) * centre);
    world!.velocity(s.entity!, -Math.sin(angle) * v, 0, Math.cos(angle) * v);
    world!.spin(s.entity!, (Math.cos(angle) * v) / s.radius, 0, (Math.sin(angle) * v) / s.radius);
  };
  if (!ctx.still) {
    void ctx.physics().then(({ World, StaticMesh }) => {
      if (gone) return;
      world = new World(scene);
      const well = world.add(new StaticMesh(dish, undefined, { smoothEdges: true }));
      well.body.setFriction(0.9);
      for (const s of stones) {
        s.entity = world.sphere(s.radius, s.mesh, options);
        launch(s, s.orbit, s.angle);
      }
    });
  }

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
      if (world) {
        world.step(dt);
        for (const s of stones) {
          const p = s.entity!.three.position;
          if (s.out < 0 && (p.y < -1.9 || Math.hypot(p.x, p.z) > RIM + 1)) s.out = 0;
          if (s.out < 0) continue;
          // Through the middle: wait out of sight inside the drum, then back on the rim.
          s.out += dt;
          world.place(s.entity!, 0, -2 + s.radius, 0);
          world.velocity(s.entity!, 0, 0, 0);
          if (s.out > 0.9) {
            s.out = -1;
            launch(s, 3.7, random() * Math.PI * 2);
          }
        }
        if (time - told > 0.5) {
          told = time;
          ctx.readout(`3 marbles · 1 mesh · Bullet step ${world.stepMs.toFixed(1)} ms`);
        }
      } else if (!ctx.still) {
        for (const s of stones) {
          const v = orbitSpeed(s.orbit);
          s.angle += (v / s.orbit) * dt;
          seat(s, s.orbit, s.angle);
          radial.set(Math.cos(s.angle), 0, Math.sin(s.angle));
          s.mesh.quaternion.premultiply(turn.setFromAxisAngle(radial, (v / s.radius) * dt));
        }
      }
      // A slow walk round the piece, looking down into it.
      const yaw = 0.6 + time * 0.045;
      const distance = fitDistance(camera, aspect > 1 ? 5.4 : 5.9, aspect);
      camera.position.set(Math.sin(yaw) * distance * 0.8, distance * 0.6 - 1, Math.cos(yaw) * distance * 0.8);
      camera.lookAt(0, -1, 0);
      renderer.render(scene, camera);
    },
    dispose() {
      gone = true;
      world?.dispose();
      for (const map of maps) map.dispose();
      bin.dispose();
    },
  };
};
