import { NoToneMapping, PCFSoftShadowMap, PerspectiveCamera, Scene, Vector3 } from 'three';

import type { Quarry } from '../../../../demos/asteroid-mining/quarry';
import type { SeedWorld } from '../../../../demos/asteroid-mining/world';
import type { HeroContext, HeroScene } from '../core';
import { follow, pacer } from '../pace';

/* Arcade: the asteroid of the film SEED behind the whole homepage, the robot standing where it was
   built, breathing and looking over the hills. The world is the mining example's (it needs the
   engine, so it arrives after the page; the dark violet background stands in until then, and for
   good without WebGL). It is a backdrop at 1 device pixel: the film's grade at 1.25 made an Apple
   M1 draw a 1512 × 945 window in 48 ms. */

const PIXEL_RATIO = 1;
/**
 * Frames closer together than this are skipped: every frame at 60 Hz (whose intervals wander
 * 16.4 to 16.9 ms, so 1/61 would drop some), every other at 120. Phones draw every other frame.
 */
const MAX_RATE = 75;
/** Seconds the camera takes to follow the pointer most of the way: a lean, never a jump. */
const LEAN_EASE = 0.35;
/** The robot's height (seed/world/robot.ts) and the share of the stage's window it fills. */
const ROBOT = 13.7;
const FILL = 0.9;
const FOV = 50;

/**
 * The ground's height between the middles of its columns. Block tops are whole units apart, and a
 * camera clearing them stepped a unit up or down whenever a sample crossed into the next column:
 * 24 jumps a minute with the pointer still, 36 with it moving (1512 x 945, ticket #1486).
 */
export const level = (quarry: Quarry, x: number, z: number) => {
  const [i, k] = [Math.floor(x - 0.5), Math.floor(z - 0.5)];
  const [u, v] = [x - 0.5 - i, z - 0.5 - k];
  const at = (a: number, b: number) => quarry.ground(a + 0.5, b + 0.5);
  return (at(i, k) * (1 - u) + at(i + 1, k) * u) * (1 - v) + (at(i, k + 1) * (1 - u) + at(i + 1, k + 1) * u) * v;
};

export const mount = (ctx: HeroContext): HeroScene => {
  const { renderer } = ctx;
  const canvas = renderer.domElement;
  const backdrop = canvas.parentElement!;
  backdrop.removeAttribute('data-scene-ready');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 4000);
  let world: SeedWorld | undefined;
  let gone = false;
  const pace = pacer(MAX_RATE, ctx.coarse);
  let shown = false;
  let warming = false;
  let revealFrame = 0;
  // The pointer's lean on the camera, eased towards where the pointer is. It stays where the
  // pointer was left: dropping it when the pointer went idle threw the camera 2 units sideways.
  const lean = { x: 0, y: 0 };
  let poll: ReturnType<typeof setInterval> | undefined;
  let size = [1, 1];
  // Where the hero's window for the robot is, as the page lays it out unscrolled.
  let frame = { x: 0.5, y: 0.6, height: 0.45 };
  const centre = new Vector3();
  const way = new Vector3();

  const measure = () => {
    const window_ = document.querySelector('.m3h-stage')?.getBoundingClientRect();
    if (!window_ || !window_.height) return;
    const top = window_.top + scrollY;
    frame = { x: (window_.left + window_.width / 2) / size[0], y: (top + window_.height / 2) / size[1], height: Math.min(0.75, (window_.height * FILL) / size[1]) };
  };

  const place = (time: number) => {
    if (!world) return;
    const { figure, forward, quarry } = world;
    const base = figure.robot.base;
    centre.copy(base).setY(base.y + ROBOT / 2);
    // Far enough for the robot to fill its window; in front of it, swinging slowly, the pointer leaning it.
    const distance = ROBOT / frame.height / (2 * Math.tan((FOV * Math.PI) / 360));
    const swing = 0.32 * Math.sin(time * 0.045) + 0.18 + 0.06 * lean.x;
    way.copy(forward).applyAxisAngle(new Vector3(0, 1, 0), swing);
    camera.position.copy(base).addScaledVector(way, distance);
    // Over whatever hill lies between, then a little higher still, looking at the robot's middle.
    let clear = base.y + 10;
    for (let s = 0.3; s <= 1; s += 0.05) clear = Math.max(clear, level(quarry, base.x + way.x * distance * s, base.z + way.z * distance * s) + 6);
    camera.position.y = clear + 0.8 * Math.sin(time * 0.06) - 0.6 * lean.y;
    camera.lookAt(centre);
    // The robot's middle on the window's middle, wherever the page put it.
    const [w, h] = size;
    camera.setViewOffset(w, h, w / 2 - frame.x * w, h / 2 - frame.y * h, w, h);
    quarry.detail(camera.position);
  };

  const draw = (time: number, dt = 0) => {
    if (!world) return;
    const still = ctx.still;
    if (!still) {
      lean.x = follow(lean.x, ctx.pointer.x, dt, LEAN_EASE);
      lean.y = follow(lean.y, ctx.pointer.y, dt, LEAN_EASE);
    }
    world.figure.idle(time, still);
    place(still ? 0 : time);
    world.look.set({ bloom: 0.5 }, time);
    world.render();
  };

  // Keep the opaque cover while the loaded sky and its environment get their first GPU renders.
  // Fade the cover, not the canvas: an uninitialised WebGL frame must never show through.
  const reveal = () => {
    if (gone || shown || warming || !world || world.sky.cube.version === 0) return;
    warming = true;
    clearInterval(poll);
    draw(0);
    revealFrame = requestAnimationFrame(() => {
      if (gone) return;
      draw(0);
      revealFrame = requestAnimationFrame(() => {
        if (gone) return;
        draw(0);
        shown = true;
        backdrop.setAttribute('data-scene-ready', '');
      });
    });
  };

  const fit = (w: number, h: number) => {
    size = [w, h];
    renderer.setPixelRatio(Math.min(renderer.getPixelRatio(), PIXEL_RATIO));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    measure();
    world?.resize(w, h);
  };

  void import('../../../../demos/asteroid-mining/world')
    .then(({ buildWorld }) => {
      if (gone) return;
      world = buildWorld({ renderer, scene }, camera, { shadowSize: ctx.coarse ? 1024 : 2048 });
      scene.add(world.sky.three, world.quarry.three);
      world.look.setShadow(world.site.x, world.site.y, world.site.z, 46);
      fit(size[0], size[1]);
      draw(0);
      // A still scene is drawn once: it waits here for the sky instead of in frame().
      poll = setInterval(reveal, 200);
    })
    .catch((err) => console.error(err));

  return {
    resize: fit,
    paint() {},
    frame(dt, time) {
      const elapsed = pace(dt);
      if (elapsed === null) return;
      draw(time, elapsed);
      reveal();
    },
    dispose() {
      gone = true;
      clearInterval(poll);
      cancelAnimationFrame(revealFrame);
      backdrop.removeAttribute('data-scene-ready');
      world?.dispose();
      world?.quarry.dispose();
      world?.sky.dispose();
      renderer.toneMapping = NoToneMapping;
      renderer.toneMappingExposure = 1;
    },
  };
};
