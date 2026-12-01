import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, NormalBlending, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

import type { HeroContext, HeroScene, Phys } from '../core';
import { Bin, fitDistance, painted, rng } from '../kit';

/* Prism: the break. Ten glass marbles racked on a mirror floor, a cue marble sent into them at
   half speed, and once they have come to rest they glide back and it happens again. A click
   breaks again at once. */

const R = 0.5;
const SPECTRUM = ['#ff4d6d', '#ff9e40', '#ffd166', '#5fe3a1', '#4cc9f0', '#7b61ff'];
/** The unseen ring the break stays inside: its radius, and its centre on x, right of the headline. */
const [ARENA, ARENA_X] = [6, 2.3];
const CUE_FROM = new Vector3(-2.8, R, 0);
const SLOW = 0.5;

// Three twisted blades inside each marble, the cat's eye that shows it rolling.
const vanes = () => {
  const [position, color, index]: number[][] = [[], [], []];
  const SEGMENTS = 14;
  for (let blade = 0; blade < 3; blade++) {
    const base = position.length / 3;
    for (let i = 0; i <= SEGMENTS; i++) {
      const t = (i / SEGMENTS) * 2 - 1;
      const width = 0.29 * Math.cos((t * Math.PI) / 2);
      const angle = (blade * 2 * Math.PI) / 3 + t * 1.3;
      position.push(0, t * 0.34, 0, Math.cos(angle) * width, t * 0.34, Math.sin(angle) * width);
      color.push(0.45, 0.45, 0.45, 1, 1, 1);
    }
    for (let i = 0; i < SEGMENTS; i++) {
      const k = base + i * 2;
      index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  return geometry;
};

// A glass shell: clear face-on, bright (or, on white, dark) at the rim, two highlights.
const glass = () =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { rim: { value: new Color() }, body: { value: new Color() }, edge: { value: 0.8 } },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 rim;
      uniform vec3 body;
      uniform float edge;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vView);
        float fresnel = pow(1.0 - max(dot(n, v), 0.0), 2.6);
        float key = pow(max(dot(n, normalize(normalize(vec3(-0.5, 0.8, 0.6)) + v)), 0.0), 220.0);
        float fill = pow(max(dot(n, normalize(normalize(vec3(0.7, 0.45, 0.4)) + v)), 0.0), 50.0) * 0.3;
        float light = key + fill;
        gl_FragColor = vec4(mix(body, rim, fresnel) + vec3(light), clamp(0.06 + fresnel * edge + light, 0.0, 1.0));
        #include <colorspace_fragment>
      }`,
  });

// The floor: the empty stage's colour with a pool of light, plus whatever the mirror sees that is
// not the empty stage. So it has no edge against the page, in light or dark.
const mirror = {
  name: 'M3Mirror',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, stage: { value: new Color() }, pool: { value: new Color() }, rule: { value: new Color() }, strength: { value: 0.4 } },
  vertexShader: `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec3 stage;
    uniform vec3 pool;
    uniform vec3 rule;
    uniform float strength;
    varying vec4 vUv;
    varying vec3 vWorld;
    void main() {
      vec3 seen = texture2DProj(tDiffuse, vUv).rgb;
      float lit = 1.0 - smoothstep(0.5, 9.0, length(vWorld.xz - vec2(2.3, 0.0)));
      // Ruled in squares that shrink towards a horizon: the cue that the marbles stand at different depths.
      vec2 cell = vWorld.xz / 1.3;
      vec2 width = fwidth(cell);
      vec2 near = abs(fract(cell - 0.5) - 0.5) / width;
      float lines = (1.0 - min(min(near.x, near.y), 1.0)) * (1.0 - smoothstep(0.3, 0.8, max(width.x, width.y)));
      float away = exp(-distance(vWorld, cameraPosition) * 0.03);
      // Fainter away from the marbles, where the words are set over it.
      vec3 ground = mix(mix(stage, pool, lit), rule, lines * away * mix(0.4, 1.0, lit));
      gl_FragColor = vec4(ground + (seen - stage) * strength, 1.0);
      #include <colorspace_fragment>
    }`,
};

type Marble = { group: Group; glow: Mesh; home: Vector3; from: Vector3; entity?: InstanceType<Phys['PhysicEntity']> };

export const mount = (ctx: HeroContext): HeroScene => {
  const { renderer } = ctx;
  const bin = new Bin();
  const scene = new Scene();
  const background = new Color();
  scene.background = background;
  const random = rng(7);
  const camera = new PerspectiveCamera(40, 1, 0.1, 200);
  const look = new Vector3();
  let aspect = 1;

  const floor = new Reflector(bin.add(new PlaneGeometry(400, 400)), { shader: mirror, clipBias: 0.003, textureWidth: 1024, textureHeight: 1024 });
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const floorUniforms = (floor.material as ShaderMaterial).uniforms;

  const shellGeometry = bin.add(new SphereGeometry(R, 48, 32));
  const vaneGeometry = bin.add(vanes());
  const glowGeometry = bin.add(new PlaneGeometry(3.4, 3.4));
  const glowMap = bin.add(
    painted(128, (c, size) => {
      const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.3, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, size, size);
    }),
  );
  const shell = bin.add(glass());

  // The cue first, then the rack: rows of one to four, the point towards the cue.
  const marbles: Marble[] = [];
  const add = (home: Vector3, tint: string | null) => {
    const group = new Group();
    group.position.copy(home);
    const inner = bin.add(new MeshBasicMaterial({ side: DoubleSide, vertexColors: true }));
    inner.userData.tint = tint;
    const vane = new Mesh(vaneGeometry, inner);
    vane.rotation.set(random() * 6, random() * 6, random() * 6);
    group.add(vane, new Mesh(shellGeometry, shell));
    const glowMaterial = bin.add(new MeshBasicMaterial({ map: glowMap, transparent: true, depthWrite: false }));
    glowMaterial.userData.tint = tint;
    const glow = new Mesh(glowGeometry, glowMaterial);
    glow.rotation.x = -Math.PI / 2;
    scene.add(group, glow);
    marbles.push({ group, glow, home, from: home.clone() });
  };
  add(CUE_FROM.clone(), null);
  let n = 0;
  for (let row = 0; row < 4; row++) {
    for (let j = 0; j <= row; j++) add(new Vector3(0.6 + row * (R * 1.74), R, (j - row / 2) * (2 * R + 0.012)), SPECTRUM[n++ % SPECTRUM.length]);
  }

  const paint = () => {
    const dark = ctx.dark();
    background.set(ctx.css('--vp-c-bg', dark ? '#060607' : '#f7f7f5'));
    floorUniforms.stage.value.copy(background);
    floorUniforms.pool.value.set(dark ? '#1b1b22' : '#ffffff');
    floorUniforms.rule.value.set(dark ? '#454556' : '#c2c2bb');
    floorUniforms.strength.value = dark ? 0.42 : 0.3;
    shell.uniforms.rim.value.set(dark ? '#dbeaff' : '#1b2030');
    shell.uniforms.body.value.set(dark ? '#0a0c12' : '#ffffff');
    shell.uniforms.edge.value = dark ? 0.85 : 0.6;
    for (const { group, glow } of marbles) {
      const inner = (group.children[0] as Mesh).material as MeshBasicMaterial;
      inner.color.set(inner.userData.tint ?? (dark ? '#f2f2f0' : '#2a2a30'));
      const g = glow.material as MeshBasicMaterial;
      g.color.set(g.userData.tint ?? (dark ? '#9aa4b8' : '#6a6a78'));
      g.blending = dark ? AdditiveBlending : NormalBlending;
      g.opacity = dark ? 0.5 : 0.34;
    }
  };
  paint();

  let world: InstanceType<Phys['World']> | undefined;
  let gone = false;
  // 'aim' until the physics lands, then break, run, rest and re-rack for ever.
  let phase: 'aim' | 'run' | 'rest' | 'rack' = 'aim';
  let clock = 0;
  let rackTime = 1.5;
  const strike = () => {
    if (!world) return;
    const cue = marbles[0];
    world.place(cue.entity!, cue.home.x, R, cue.home.z);
    world.velocity(cue.entity!, 17, 0, (random() - 0.5) * 1.6);
    phase = 'run';
    clock = 0;
  };
  const rerack = (seconds: number) => {
    for (const m of marbles) m.from.copy(m.entity!.three.position);
    rackTime = seconds;
    phase = 'rack';
    clock = 0;
  };

  if (!ctx.still) {
    void ctx.physics().then(({ World }) => {
      if (gone) return;
      world = new World(scene);
      world.timeScale = SLOW;
      world.place(world.box(60, 1, 60, undefined, { friction: 0.3, restitution: 0.3 }), 0, -0.5, 0);
      // A ring of twelve walls, unseen, keeps the break in the frame.
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const wall = world.box(0.5, 3, 2 * ARENA * Math.tan(Math.PI / 12) + 0.6, undefined, { restitution: 0.85, friction: 0.1 });
        world.place(wall, ARENA_X + Math.cos(a) * ARENA, 1.5, Math.sin(a) * ARENA, 0, Math.sin(-a / 2), 0, Math.cos(-a / 2));
      }
      for (const m of marbles) m.entity = world.sphere(R, m.group, { mass: 1, friction: 0.3, restitution: 0.93, damping: [0.13, 0.12] });
      clock = 0;
    });
  }

  let told = 0;
  return {
    resize(width, height) {
      aspect = width / height;
      camera.aspect = aspect;
      // Tall, the copy fills the lower two thirds: the break plays in the top one.
      if (aspect > 1.15) camera.clearViewOffset();
      else camera.setViewOffset(width, height, 0, height * 0.27, width, height);
      camera.updateProjectionMatrix();
    },
    paint,
    tap() {
      if (world && phase !== 'aim') rerack(0.5);
    },
    frame(dt, time) {
      clock += dt;
      const cue = marbles[0];
      if (phase === 'aim') {
        // The cue feathers back and forth, as before a shot, until the physics is in.
        if (world) {
          if (clock > 0.3) strike();
        } else {
          cue.group.position.x = CUE_FROM.x - 0.3 + Math.sin(time * 2.6) * 0.3;
          cue.group.rotation.z = -cue.group.position.x / R;
        }
      } else if (world && phase === 'run') {
        if (clock > 2.5 && (clock > 11 || marbles.every((m) => world!.speed(m.entity!) < 0.12))) {
          phase = 'rest';
          clock = 0;
        }
      } else if (world && phase === 'rest') {
        if (clock > 0.7) rerack(1.5);
      } else if (world && phase === 'rack') {
        const t = Math.min(clock / rackTime, 1);
        const k = t * t * (3 - 2 * t);
        for (const m of marbles) {
          const q = m.entity!.three.quaternion;
          world.place(m.entity!, m.from.x + (m.home.x - m.from.x) * k, R, m.from.z + (m.home.z - m.from.z) * k, q.x, q.y, q.z, q.w);
          world.velocity(m.entity!, 0, 0, 0);
          world.spin(m.entity!, 0, 0, 0);
        }
        if (t >= 1 && clock > rackTime + 0.5) strike();
      }
      if (world && phase !== 'rack') world.step(dt);

      for (const m of marbles) {
        const p = (m.entity?.three ?? m.group).position;
        m.glow.position.set(p.x + 0.12, 0.004, p.z + 0.1);
      }
      // Wide, the copy sits bottom left and the break plays to its right.
      const wide = aspect > 1.15;
      const sway = Math.sin(time * 0.11) * 0.16;
      const distance = fitDistance(camera, wide ? 5.4 : 6.2, aspect);
      look.set(wide ? -3.3 : ARENA_X, 0.1, 0);
      camera.position.set(look.x + Math.sin(0.34 + sway) * distance * 0.97, distance * (wide ? 0.21 : 0.36), Math.cos(0.34 + sway) * distance * 0.97);
      camera.lookAt(look);
      if (world && time - told > 0.5) {
        told = time;
        ctx.readout(`${world.count} bodies · ${SLOW}× speed · Bullet step ${world.stepMs.toFixed(1)} ms`);
      }
      renderer.render(scene, camera);
    },
    dispose() {
      gone = true;
      world?.dispose();
      floor.dispose();
      bin.dispose();
    },
  };
};
