import { AmbientLight, BoxGeometry, Color, CylinderGeometry, DirectionalLight, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, NearestFilter, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3, WebGLRenderTarget } from 'three';

import type { HeroContext, HeroScene, Phys } from '../core';
import { Bin, fitDistance } from '../kit';

/* Arcade: a tilt maze. The board leans where the pointer is and the ball rolls downhill to the
   coins; left alone, it plays itself (an attract mode). Drawn small and scaled up without
   smoothing, then cut to a few colours with an ordered dither: four LCD greens in light, a CRT's
   in dark. */

const MAZE = [
  '###########',
  '#o..#....o#',
  '#.#.#.###.#',
  '#.#...#...#',
  '#.#####.#.#',
  '#...o...#.#',
  '#.###.###.#',
  '#.#o..#..o#',
  '#.#.###.#.#',
  '#o..#...#o#',
  '###########',
];
const N = MAZE.length;
const R = 0.3;
const MAX_TILT = 0.22;
const cell = (i: number, j: number) => new Vector3(j - (N - 1) / 2, 0, i - (N - 1) / 2);
const open = (i: number, j: number) => MAZE[i]?.[j] !== undefined && MAZE[i][j] !== '#';

// Breadth-first through the corridors: the cells from one to another, the second included.
const route = (from: number[], to: number[]) => {
  const key = (c: number[]) => c[0] * N + c[1];
  const came = new Map<number, number[] | null>([[key(from), null]]);
  const queue = [from];
  while (queue.length) {
    const at = queue.shift()!;
    if (key(at) === key(to)) break;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = [at[0] + di, at[1] + dj];
      if (!open(next[0], next[1]) || came.has(key(next))) continue;
      came.set(key(next), at);
      queue.push(next);
    }
  }
  const cells: number[][] = [];
  for (let at: number[] | null | undefined = to; at && key(at) !== key(from); at = came.get(key(at))) cells.unshift(at);
  return cells;
};

const screen = () =>
  new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    transparent: true,
    uniforms: { src: { value: null }, low: { value: new Vector2(1, 1) }, scale: { value: 1 }, lcd: { value: 0 }, ramp: { value: [new Color(), new Color(), new Color(), new Color()] } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D src;
      uniform vec2 low;
      uniform float scale;
      uniform float lcd;
      uniform vec3 ramp[4];
      float bayer(vec2 p) {
        int x = int(mod(p.x, 4.0));
        int y = int(mod(p.y, 4.0));
        int i = x + y * 4;
        float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
        return (m[i] + 0.5) / 16.0;
      }
      void main() {
        vec2 pixel = floor(gl_FragCoord.xy / scale);
        vec4 t = texture2D(src, (pixel + 0.5) / low);
        if (t.a < 0.5) discard;
        float d = bayer(pixel) - 0.5;
        // Cut in display values, where the steps look even.
        vec3 shown = pow(t.rgb, vec3(1.0 / 2.2));
        vec3 colour;
        if (lcd > 0.5) {
          // Four greens: light to dark, by brightness.
          float l = dot(shown, vec3(0.299, 0.587, 0.114)) + d * 0.16;
          colour = l > 0.75 ? ramp[0] : l > 0.5 ? ramp[1] : l > 0.25 ? ramp[2] : ramp[3];
        } else {
          colour = pow(floor(shown * 3.0 + 0.5 + d * 0.4) / 3.0, vec3(2.2));
        }
        gl_FragColor = vec4(colour, 1.0);
        #include <colorspace_fragment>
      }`,
  });

export const mount = (ctx: HeroContext): HeroScene => {
  const { renderer } = ctx;
  const bin = new Bin();
  const scene = new Scene();
  const board = new Group();
  scene.add(board);
  const camera = new PerspectiveCamera(28, 1, 0.5, 200);

  scene.add(new AmbientLight(0xffffff, 0.42 * Math.PI));
  const sun = new DirectionalLight(0xffffff, 0.72 * Math.PI);
  sun.position.set(-3, 9, 5);
  scene.add(sun);

  const tone = { floor: bin.add(new MeshLambertMaterial()), wall: bin.add(new MeshLambertMaterial()), ball: bin.add(new MeshLambertMaterial()), coin: bin.add(new MeshLambertMaterial()) };
  const base = new Mesh(bin.add(new BoxGeometry(N, 0.4, N)), tone.floor);
  base.position.y = -0.2;
  board.add(base);

  const wallCells: Vector3[] = [];
  const coinCells: number[][] = [];
  MAZE.forEach((row, i) => [...row].forEach((c, j) => {
    if (c === '#') wallCells.push(cell(i, j));
    if (c === 'o') coinCells.push([i, j]);
  }));
  const walls = new InstancedMesh(bin.add(new BoxGeometry(1, 0.7, 1)), tone.wall, wallCells.length);
  wallCells.forEach((p, i) => walls.setMatrixAt(i, new Matrix4().makeTranslation(p.x, 0.35, p.z)));
  board.add(walls);

  const coinGeometry = bin.add(new CylinderGeometry(0.26, 0.26, 0.07, 14));
  const coins = coinCells.map(([i, j]) => {
    const mesh = new Mesh(coinGeometry, tone.coin);
    mesh.position.copy(cell(i, j)).setY(0.42);
    mesh.rotation.z = Math.PI / 2;
    board.add(mesh);
    return { mesh, at: cell(i, j) };
  });

  // The ball starts on the first coin's cell and tours them in order, for ever.
  const start = coinCells[0];
  const ball = new Mesh(bin.add(new SphereGeometry(R, 20, 14)), tone.ball);
  ball.position.copy(cell(start[0], start[1])).setY(R);
  board.add(ball);
  const tour: Vector3[] = [];
  coinCells.forEach((from, k) => tour.push(...route(from, coinCells[(k + 1) % coinCells.length]).map(([i, j]) => cell(i, j))));

  const target = bin.add(new WebGLRenderTarget(1, 1, { minFilter: NearestFilter, magFilter: NearestFilter }));
  const glass = bin.add(screen());
  glass.uniforms.src.value = target.texture;
  const front = new Scene();
  front.add(new Mesh(bin.add(new PlaneGeometry(2, 2)), glass));
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const paint = () => {
    const lcd = !ctx.dark();
    glass.uniforms.lcd.value = lcd ? 1 : 0;
    (glass.uniforms.ramp.value as Color[]).forEach((c, i) => c.set(ctx.css(`--m3-s${i + 1}`, '#306850')));
    // On the LCD only brightness survives; on the CRT the colours do.
    tone.floor.color.set(lcd ? '#e6e6e6' : ctx.css('--m3-s2', '#3a2f7a'));
    tone.wall.color.set(lcd ? '#7a7a7a' : ctx.css('--m3-s3', '#3de0ff'));
    tone.ball.color.set(lcd ? '#101010' : ctx.css('--m3-s4', '#f4f0ff'));
    tone.coin.color.set(lcd ? '#3c3c3c' : ctx.css('--m3-s6', '#ffe14d'));
  };
  paint();

  let world: InstanceType<Phys['World']> | undefined;
  let body: InstanceType<Phys['PhysicEntity']> | undefined;
  let gone = false;
  if (!ctx.still) {
    void ctx.physics().then(({ World }) => {
      if (gone) return;
      // The bodies live in the board's frame: the board only looks tilted, gravity is what leans.
      world = new World(board);
      world.place(world.box(N, 1, N, undefined, { friction: 0.6, restitution: 0.2 }), 0, -0.5, 0);
      for (const p of wallCells) world.place(world.box(1, 2, 1, undefined, { friction: 0.2, restitution: 0.45 }), p.x, 1, p.z);
      body = world.sphere(R, ball, { mass: 1, friction: 0.6, restitution: 0.3, damping: [0.35, 0.3] });
    });
  }

  const tilt = new Vector2();
  const want = new Vector2();
  let next = 0;
  let stuck = 0;
  let score = 0;
  let left = coins.length;
  let cleared = -1;
  let aspect = 1;
  let told = 0;
  return {
    resize(width, height) {
      aspect = width / height;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      const buffer = renderer.getDrawingBufferSize(new Vector2());
      // About 190 rows whatever the screen: each drawn pixel is a block of `scale` real ones.
      const scale = Math.max(2, Math.round(buffer.y / 190));
      const low = new Vector2(Math.ceil(buffer.x / scale), Math.ceil(buffer.y / scale));
      target.setSize(low.x, low.y);
      glass.uniforms.low.value.copy(low);
      glass.uniforms.scale.value = scale;
    },
    paint,
    frame(dt, time) {
      for (const c of coins) c.mesh.rotation.y = time * 3;
      const manual = ctx.pointer.active && !ctx.coarse;
      if (world && body) {
        const p = body.three.position;
        if (manual) want.set(ctx.pointer.x, ctx.pointer.y).clampLength(0, 1);
        else {
          // Lean towards the next cell of the tour, easing off with the speed already made.
          const goal = tour[next];
          const v = body.body.getLinearVelocity();
          want.set((goal.x - p.x) * 1.5 - v.x() * 0.3, (goal.z - p.z) * 1.5 - v.z() * 0.3).clampLength(0, 1);
          stuck += dt;
          if (Math.hypot(goal.x - p.x, goal.z - p.z) < 0.4 || stuck > 5) {
            next = (next + 1) % tour.length;
            stuck = 0;
          }
        }
        tilt.lerp(want, Math.min(1, dt * 6));
        world.gravity(tilt.x * 13, -10, tilt.y * 13);
        world.step(dt);
        for (const c of coins) {
          if (!c.mesh.visible || Math.hypot(c.at.x - p.x, c.at.z - p.z) > 0.5) continue;
          c.mesh.visible = false;
          score += 100;
          if (--left === 0) cleared = 0;
        }
        if (cleared >= 0 && (cleared += dt) > 1.6) {
          cleared = -1;
          left = coins.length;
          for (const c of coins) c.mesh.visible = true;
        }
        if (time - told > 0.25) {
          told = time;
          ctx.readout(`${manual ? '1P' : 'DEMO'}  SCORE ${String(score).padStart(6, '0')}  ${cleared >= 0 ? 'STAGE CLEAR' : `COINS ${coins.length - left}/${coins.length}`}`);
        }
      } else if (!ctx.still) {
        // Until the physics lands the board rocks on its own.
        tilt.set(Math.sin(time * 1.3) * 0.5, Math.cos(time * 0.9) * 0.5);
      }
      board.rotation.set(tilt.y * MAX_TILT, 0, -tilt.x * MAX_TILT);

      const distance = fitDistance(camera, aspect > 1.2 ? 6.2 : 7.5, aspect);
      camera.position.set(0, distance * 0.83, distance * 0.56);
      camera.lookAt(0, 0, 0.5);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(front, flat);
    },
    dispose() {
      gone = true;
      world?.dispose();
      walls.dispose();
      bin.dispose();
    },
  };
};
