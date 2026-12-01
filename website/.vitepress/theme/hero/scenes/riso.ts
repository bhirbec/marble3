import { AmbientLight, BoxGeometry, Color, DirectionalLight, Mesh, MeshLambertMaterial, OrthographicCamera, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, ShaderMaterial, ShadowMaterial, SphereGeometry, Vector2, Vector3, WebGLRenderTarget } from 'three';

import type { HeroContext, HeroScene, Phys } from '../core';
import { Bin, fitDistance } from '../kit';

/* Riso: chain reaction. A marble rolls into a line of dominoes set along an S; when the last has
   fallen they stand up again, last first, and it runs again. The scene is drawn into a buffer as
   ink amounts and printed to the page as two plates, a little out of register: the dominoes in
   three flat tones of their ink, lit from one side, and only their shadows in halftone. */

const [THICK, TALL, WIDE, SPACING, R] = [0.2, 1.5, 0.8, 0.74, 0.5];

/* The buffer's channels: a plate-one object is red (its shade in r), a plate-two object green with
   blue as its mark, and the ground writes only alpha, the shadow. */
const print = () =>
  new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { src: { value: null }, size: { value: new Vector2(1, 1) }, cell: { value: 7 }, inkA: { value: new Color() }, inkB: { value: new Color() }, onBlack: { value: 0 } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D src;
      uniform vec2 size;
      uniform float cell;
      uniform vec3 inkA;
      uniform vec3 inkB;
      uniform float onBlack;
      // A lit face is a light tint of its ink, a face turned away a mid one, a face in shadow the full ink.
      float tone(float shade) {
        return shade > 0.8 ? 0.2 : shade > 0.5 ? 0.52 : 1.0;
      }
      // What a plate lays down solid at a pixel: x for plate one's objects, y for plate two's.
      vec2 solids(vec2 px) {
        vec4 t = texture2D(src, px / size);
        float object = smoothstep(0.55, 0.95, t.a);
        float second = step(0.5, t.b);
        return object * vec2((1.0 - second) * tone(t.r), second * tone(t.g));
      }
      // The shadows, in plate one's dots: each as big as the shadow under its centre is dark.
      float shadow(vec2 px) {
        mat2 turn = mat2(cos(0.26), -sin(0.26), sin(0.26), cos(0.26));
        vec2 p = turn * px;
        vec2 centre = (floor(p / cell) + 0.5) * cell;
        vec4 t = texture2D(src, (transpose(turn) * centre) / size);
        float dark = t.a * (1.0 - smoothstep(0.55, 0.95, t.a)) * 1.6;
        float radius = sqrt(clamp(dark, 0.0, 1.0)) * cell * 0.7;
        return (1.0 - smoothstep(radius - 0.8, radius + 0.8, distance(p, centre))) * smoothstep(0.0, 0.05, dark);
      }
      void main() {
        float a = max(solids(gl_FragCoord.xy).x, shadow(gl_FragCoord.xy) * (1.0 - smoothstep(0.55, 0.95, texture2D(src, gl_FragCoord.xy / size).a)));
        float b = solids(gl_FragCoord.xy + vec2(2.5, -1.5)).y;
        vec3 paper = mix(vec3(1.0), inkA, a) * mix(vec3(1.0), inkB, b);
        gl_FragColor = vec4(mix(paper, inkA * a + inkB * b, onBlack), 1.0);
        #include <colorspace_fragment>
      }`,
  });

type Domino = { mesh: Mesh; home: Vector3; upright: Quaternion; from: Vector3; fallen: Quaternion; entity?: InstanceType<Phys['PhysicEntity']> };

export const mount = (ctx: HeroContext): HeroScene => {
  const { renderer } = ctx;
  const bin = new Bin();
  const scene = new Scene();

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const camera = new PerspectiveCamera(27, 1, 0.5, 200);
  // Lambert divides by π: 0.3 of full in shadow, 1 on a face square to the sun.
  scene.add(new AmbientLight(0xffffff, 0.3 * Math.PI));
  const sun = new DirectionalLight(0xffffff, 0.86 * Math.PI);
  sun.position.set(-5, 9, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(ctx.coarse ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 });
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  bin.add(sun);

  const plateA = bin.add(new MeshLambertMaterial({ color: 0xff0000 }));
  const plateB = bin.add(new MeshLambertMaterial({ color: 0x00ff00, emissive: 0x0000ff }));
  const floor = new Mesh(bin.add(new PlaneGeometry(80, 80)), bin.add(new ShadowMaterial({ opacity: 0.5 })));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Dominoes every SPACING along x = s, z = sin: walk the curve finely and drop one each time.
  const path = (s: number) => new Vector3(-5.3 + 10.6 * s, 0, 1.95 * Math.sin(s * Math.PI * 2));
  const slab = bin.add(new BoxGeometry(THICK, TALL, WIDE));
  const dominoes: Domino[] = [];
  let [walked, previous] = [SPACING, path(0)];
  for (let i = 1; i <= 2000; i++) {
    const point = path(i / 2000);
    walked += point.distanceTo(previous);
    if (walked >= SPACING) {
      walked = 0;
      const heading = point.clone().sub(previous);
      const mesh = new Mesh(slab, dominoes.length % 6 === 3 ? plateB : plateA);
      mesh.position.set(point.x, TALL / 2, point.z);
      mesh.rotation.y = -Math.atan2(heading.z, heading.x);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      dominoes.push({ mesh, home: mesh.position.clone(), upright: mesh.quaternion.clone(), from: new Vector3(), fallen: new Quaternion() });
    }
    previous = point;
  }
  const first = dominoes[0].home;
  const along = dominoes[1].home.clone().sub(first).normalize();
  const tee = first.clone().addScaledVector(along, -2.9).setY(R);
  const marble = new Mesh(bin.add(new SphereGeometry(R, 32, 20)), plateB);
  marble.position.copy(tee);
  marble.castShadow = marble.receiveShadow = true;
  scene.add(marble);

  const target = bin.add(new WebGLRenderTarget(1, 1, { samples: 4 }));
  const plates = bin.add(print());
  plates.uniforms.src.value = target.texture;
  const page = new Scene();
  page.add(new Mesh(bin.add(new PlaneGeometry(2, 2)), plates));
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const paint = () => {
    plates.uniforms.inkA.value.set(ctx.css('--m3-s1', '#2440d9'));
    plates.uniforms.inkB.value.set(ctx.css('--m3-s2', '#ff48b0'));
    plates.uniforms.onBlack.value = ctx.dark() ? 1 : 0;
  };
  paint();

  let world: InstanceType<Phys['World']> | undefined;
  let ball: InstanceType<Phys['PhysicEntity']> | undefined;
  let gone = false;
  let phase: 'wait' | 'run' | 'hold' | 'rise' = 'wait';
  let clock = 0;
  const roll = () => {
    world!.place(ball!, tee.x, R, tee.z);
    world!.velocity(ball!, along.x * 4.2, 0, along.z * 4.2);
    world!.spin(ball!, (-along.z * 4.2) / R, 0, (along.x * 4.2) / R);
    phase = 'run';
    clock = 0;
  };
  if (!ctx.still) {
    void ctx.physics().then(({ World }) => {
      if (gone) return;
      world = new World(scene);
      world.place(world.box(80, 1, 80, undefined, { friction: 0.7 }), 0, -0.5, 0);
      for (const d of dominoes) d.entity = world.box(THICK, TALL, WIDE, d.mesh, { mass: 0.4, friction: 0.55, restitution: 0.05, damping: [0.02, 0.05] });
      ball = world.sphere(R, marble, { mass: 1.4, friction: 0.5, restitution: 0.1, damping: [0.05, 0.1] });
      roll();
    });
  }

  const up = new Vector3(0, 1, 0);
  const tip = new Vector3();
  const RISE = 0.5;
  const STAGGER = 0.035;
  let aspect = 1;
  let told = 0;
  return {
    resize(width, height) {
      aspect = width / height;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      const buffer = renderer.getDrawingBufferSize(new Vector2());
      target.setSize(buffer.x, buffer.y);
      plates.uniforms.size.value.copy(buffer);
      plates.uniforms.cell.value = Math.max(4, Math.round(4.5 * renderer.getPixelRatio()));
    },
    paint,
    tap() {
      if (world && phase === 'run' && clock > 1.5) clock = 99;
    },
    frame(dt, time) {
      clock += dt;
      if (world && ball) {
        if (phase === 'run') {
          world.step(dt);
          const last = dominoes[dominoes.length - 1].entity!.three;
          const down = tip.copy(up).applyQuaternion(last.quaternion).y < 0.45;
          if (clock > 14 || (down && clock > 2)) {
            phase = 'hold';
            clock = 0;
          }
        } else if (phase === 'hold') {
          world.step(dt);
          if (clock > 1.1) {
            for (const d of dominoes) {
              d.from.copy(d.entity!.three.position);
              d.fallen.copy(d.entity!.three.quaternion);
            }
            phase = 'rise';
            clock = 0;
          }
        } else if (phase === 'rise') {
          // Last first: each stands back up along the way it fell.
          dominoes.forEach((d, i) => {
            const t = Math.min(Math.max((clock - (dominoes.length - 1 - i) * STAGGER) / RISE, 0), 1);
            const k = t * t * (3 - 2 * t);
            const q = d.entity!.three.quaternion.copy(d.fallen).slerp(d.upright, k);
            const p = d.entity!.three.position.copy(d.from).lerp(d.home, k);
            world!.place(d.entity!, p.x, p.y, p.z, q.x, q.y, q.z, q.w);
            world!.velocity(d.entity!, 0, 0, 0);
            world!.spin(d.entity!, 0, 0, 0);
          });
          world.place(ball, tee.x, R, tee.z);
          world.velocity(ball, 0, 0, 0);
          world.spin(ball, 0, 0, 0);
          if (clock > dominoes.length * STAGGER + RISE + 0.6) roll();
        }
        if (time - told > 0.5) {
          told = time;
          ctx.readout(`${world.count} bodies · 2 inks · Bullet step ${world.stepMs.toFixed(1)} ms`);
        }
      }
      const sway = Math.sin(time * 0.13) * 0.12;
      const distance = fitDistance(camera, aspect > 1.5 ? 4.9 : 5.9, aspect);
      camera.position.set(Math.sin(sway) * distance, distance * 0.46, Math.cos(sway) * distance * 0.89);
      camera.lookAt(0, 0.5, 0);

      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(page, flat);
    },
    dispose() {
      gone = true;
      world?.dispose();
      bin.dispose();
    },
  };
};
