import { NoToneMapping, PCFSoftShadowMap, PerspectiveCamera, Scene, Vector3 } from 'three';

import type { SeedWorld } from '../../../../demos/asteroid-mining/world';
import type { HeroContext, HeroScene } from '../core';

/* Arcade: the asteroid of the film SEED behind the whole homepage, the robot standing where it was
   built, breathing and looking over the hills. The world is the mining example's (it needs the
   engine, so it arrives after the page; the poster under the canvas stands in until then, and for
   good without WebGL). It is a backdrop: 30 frames a second, at most 1.25 device pixels. */

const FRAME = 1 / 30;
const PIXEL_RATIO = 1.25;
/** The robot's height (seed/world/robot.ts) and the share of the stage's window it fills. */
const ROBOT = 13.7;
const FILL = 0.9;
const FOV = 50;

export const mount = (ctx: HeroContext): HeroScene => {
  const { renderer } = ctx;
  const canvas = renderer.domElement;
  canvas.style.opacity = '0';
  canvas.style.transition = ctx.still ? '' : 'opacity 0.8s ease-out';
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 4000);
  let world: SeedWorld | undefined;
  let gone = false;
  let wait = 0;
  let shown = false;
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
    const swing = 0.32 * Math.sin(time * 0.045) + 0.18 + (ctx.pointer.active ? 0.06 * ctx.pointer.x : 0);
    way.copy(forward).applyAxisAngle(new Vector3(0, 1, 0), swing);
    camera.position.copy(base).addScaledVector(way, distance);
    // Over whatever hill lies between, then a little higher still, looking at the robot's middle.
    let clear = base.y + 10;
    for (let s = 0.3; s <= 1; s += 0.05) clear = Math.max(clear, quarry.ground(base.x + way.x * distance * s, base.z + way.z * distance * s) + 6);
    camera.position.y = clear + 0.8 * Math.sin(time * 0.06) - (ctx.pointer.active ? 0.6 * ctx.pointer.y : 0);
    camera.lookAt(centre);
    // The robot's middle on the window's middle, wherever the page put it.
    const [w, h] = size;
    camera.setViewOffset(w, h, w / 2 - frame.x * w, h / 2 - frame.y * h, w, h);
    quarry.detail(camera.position);
  };

  const draw = (time: number) => {
    if (!world) return;
    const still = ctx.still;
    world.figure.idle(time, still);
    place(still ? 0 : time);
    world.sky.turn(time, renderer.getPixelRatio());
    world.look.set({ bloom: 0.5 }, time);
    world.render();
  };

  // The canvas replaces the poster only once the galaxy is in: before that it is the poster minus its sky.
  const reveal = () => {
    if (shown || !world || world.sky.texture.version === 0) return;
    shown = true;
    clearInterval(poll);
    draw(0);
    canvas.style.opacity = '1';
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
      wait += dt;
      if (wait < FRAME) return;
      wait = 0;
      draw(time);
      reveal();
    },
    dispose() {
      gone = true;
      clearInterval(poll);
      world?.dispose();
      world?.quarry.dispose();
      world?.sky.dispose();
      renderer.toneMapping = NoToneMapping;
      renderer.toneMappingExposure = 1;
      canvas.style.opacity = canvas.style.transition = '';
    },
  };
};
