import * as THREE from 'three';

import { FPS, disposeGame } from 'wasmotion';
import { btVector3, destroy } from 'wasmotion/bullet';
import { GraphicEntity, type PhysicEntity } from 'wasmotion/entity';
import { Box, Icosahedron, Sphere } from 'wasmotion/object';
import { defaultLights } from 'wasmotion/lights';

import { SolarSystem, starfield } from '../../../demos/solar-system/system';
import { enlist } from '../gallery/budget';

/* The homepage backdrop, one Wasmotion world behind the whole page: boxes, balls and icosahedra
   rain onto a slab and pile up, and beyond them the Solar system example's orrery turns. Scrolling
   carries the camera from the pile out over the planets. It takes no input. `still` (reduced
   motion) simulates the first seconds up front and draws one frame. Colours follow the page's
   --wm-scene-* variables, so each style and light/dark repaints it. */

/** Enough under a scrim; a 3x phone would otherwise draw nine pixels per one shown. */
const MAX_PIXEL_RATIO = 1.25;
const SLAB = 9;
const SHRINK_SECONDS = 0.5;
// The orrery sits behind the pile, below the camera's line, as seen from where the tour starts.
const SYSTEM_AT = new THREE.Vector3(-230, -80, -200);

export type Universe = { ready: Promise<void>; dispose(): void };

// Seeded, so the still frame and screenshots are the same pile every time.
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const css = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/** Drops a body every so often and shrinks the oldest away, so the pile never outgrows the slab. */
class Rain extends GraphicEntity {
  private bodies: { entity: PhysicEntity; shrink: number }[] = [];
  private clock = 0;
  private spin = new btVector3(0, 0, 0);

  constructor(
    private fps: FPS,
    private random: () => number,
    private materials: THREE.MeshStandardMaterial[],
    private max: number,
  ) {
    super();
  }

  drop() {
    const r = this.random;
    const material = this.materials[Math.floor(r() * this.materials.length)];
    const kind = r();
    const entity =
      kind < 0.4 ? new Box({ width: 0.7 + r() * 0.6, height: 0.7 + r() * 0.6, depth: 0.7 + r() * 0.6, material })
      : kind < 0.7 ? new Sphere({ radius: 0.4 + r() * 0.25, material })
      : new Icosahedron({ radius: 0.5 + r() * 0.3, material });
    entity.position = new THREE.Vector3((r() - 0.5) * 5, 9 + r() * 3, (r() - 0.5) * 5);
    this.fps.add(entity);
    this.spin.setValue((r() - 0.5) * 6, (r() - 0.5) * 6, (r() - 0.5) * 6);
    entity.body.setAngularVelocity(this.spin);
    this.bodies.push({ entity, shrink: -1 });
  }

  update(delta = 0) {
    this.clock += delta;
    if (this.clock > 0.45) {
      this.clock = 0;
      this.drop();
    }
    const alive = this.bodies.filter((b) => b.shrink < 0).length;
    for (const [i, b] of this.bodies.entries()) {
      if (b.shrink < 0 && (i < alive - this.max || b.entity.three.position.y < -12)) b.shrink = 0;
      if (b.shrink < 0) continue;
      b.shrink += delta;
      b.entity.three.scale.setScalar(Math.max(0.001, 1 - b.shrink / SHRINK_SECONDS));
    }
    for (const b of this.bodies.filter((b) => b.shrink >= SHRINK_SECONDS)) this.fps.remove(b.entity);
    this.bodies = this.bodies.filter((b) => b.shrink < SHRINK_SECONDS);
  }

  dispose() {
    if (this.disposed) return;
    destroy(this.spin);
    super.dispose();
  }
}

/** The orrery as an entity, so it turns with the world's clock and stops when the world pauses. */
class Orrery extends GraphicEntity {
  constructor(readonly system: SolarSystem) {
    super();
    this.three.add(system.group);
  }

  update(delta = 0) {
    this.system.update(Math.min(delta, 0.1));
  }

  dispose() {
    if (this.disposed) return;
    this.system.dispose();
    super.dispose();
  }
}

export function mountUniverse(host: HTMLElement, { still }: { still: boolean }): Universe {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const fps = new FPS();
  const { renderer, scene, camera } = fps;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
  camera.far = 2500;

  const stars = starfield(coarse ? 1200 : 2400, 1200);
  scene.add(stars);
  scene.add(defaultLights({ shadowExtent: SLAB, shadowNormalBias: 0 }));
  const sunLight = new THREE.PointLight(0xfff2d0, 1.6, 0, 0);
  sunLight.position.copy(SYSTEM_AT);
  scene.add(sunLight);

  const orrery = new Orrery(new SolarSystem());
  orrery.three.position.copy(SYSTEM_AT);
  fps.add(orrery);

  const slabMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const slab = new Box({ mass: 0, width: SLAB, height: 0.6, depth: SLAB, material: slabMaterial });
  slab.position = new THREE.Vector3(0, -0.3, 0);
  fps.add(slab);
  const grid = new THREE.GridHelper(SLAB, 9, 0xffffff, 0xffffff);
  const gridMaterial = grid.material as THREE.LineBasicMaterial;
  gridMaterial.transparent = true;
  gridMaterial.opacity = 0.25;
  grid.position.y = 0.01;
  scene.add(grid);

  const cubes = Array.from({ length: 5 }, () => new THREE.MeshStandardMaterial({ roughness: 0.45 }));
  const rain = new Rain(fps, rng(1316), cubes, coarse ? 40 : 60);
  fps.add(rain);

  const paint = () => {
    const bg = new THREE.Color(css('--wm-scene-bg', '#05060c'));
    scene.background = bg;
    scene.fog = new THREE.Fog(bg, 30, 600);
    (stars.material as THREE.PointsMaterial).color.set(css('--wm-scene-star', '#ffffff'));
    for (const ring of orrery.system.orbits) (ring.material as THREE.LineBasicMaterial).color.set(css('--wm-scene-ring', '#ffd24a'));
    slabMaterial.color.set(css('--wm-scene-slab', '#8f86c9'));
    gridMaterial.color.set(css('--wm-scene-grid', '#ffffff'));
    cubes.forEach((m, i) => m.color.set(css(`--wm-cube-${i + 1}`, '#654ff0')));
  };
  paint();

  // Scroll position, eased: 0 frames the pile beside the hero text, 1 hangs over the orrery.
  let target = 0;
  let travel = 0;
  const born = performance.now();
  const near = new THREE.Vector3();
  const far = new THREE.Vector3();
  const look = new THREE.Vector3();
  const lookFar = SYSTEM_AT.clone().add(new THREE.Vector3(10, 0, 0));
  const aim = (seconds: number) => {
    const angle = 0.7 + Math.sin(seconds * 0.05) * 0.35;
    near.set(Math.cos(angle) * 17, 7 + Math.sin(seconds * 0.1), Math.sin(angle) * 17);
    const orbit = 0.9 + seconds * 0.015;
    far.set(SYSTEM_AT.x + Math.cos(orbit) * 120, SYSTEM_AT.y + 62, SYSTEM_AT.z + Math.sin(orbit) * 120);
    const t = THREE.MathUtils.smootherstep(travel, 0, 1);
    camera.position.lerpVectors(near, far, t);
    look.set(0, 1.2, 0).lerp(lookFar, t);
    camera.lookAt(look);
  };

  let w = 0;
  let h = 0;
  const frame = () => {
    // Wide screens keep the pile right of the text, tall ones under it; the offset fades as you travel.
    const k = 1 - Math.min(travel * 2, 1);
    if (camera.aspect > 1.1) camera.setViewOffset(w, h, -w * 0.27 * k, 0, w, h);
    else camera.setViewOffset(w, h, 0, -h * 0.22 * k, w, h);
  };
  let active = true;
  fps.renderFrame = (s, c) => {
    if (!active) return;
    if (!still) {
      travel += (target - travel) * 0.06;
      aim((performance.now() - born) / 1000);
      frame();
    }
    renderer.render(s, c);
  };

  const fit = () => {
    [w, h] = [host.clientWidth, host.clientHeight];
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.fov = THREE.MathUtils.clamp(76 - 16 * camera.aspect, 42, 62);
    frame();
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    fps.labelRenderer.setSize(w, h);
    if (still) renderer.render(scene, camera);
  };
  fps.onResizeHook = fit;

  const el = fps.start({ camera });
  host.appendChild(el);
  aim(0);
  // The engine's loading cover is for worlds you enter; the page fades this one in instead, once
  // the cover has lifted on its own (its textures are in).
  const cover = [...el.children].find((c) => (c as HTMLElement).style.zIndex === '300') as HTMLElement | undefined;
  if (cover) cover.style.visibility = 'hidden';
  const ready = new Promise<void>((done) => {
    if (!cover) return done();
    const gone = new MutationObserver(() => {
      if (cover.isConnected) return;
      gone.disconnect();
      done();
    });
    gone.observe(el, { childList: true });
    setTimeout(done, 8000);
  });

  if (still) renderer.setAnimationLoop(null);
  // The rain's first seconds, a drop every 27 steps, then 4 seconds to settle: a pile from the first frame.
  const drops = still ? 30 : 12;
  for (let step = 0; step < drops * 27 + 240; step++) {
    if (step % 27 === 0 && step < drops * 27) rain.drop();
    fps.world.stepSimulation(1 / 60, 1, 1 / 60);
  }
  fps.update(0);
  fit();

  const onScroll = () => {
    const room = document.documentElement.scrollHeight - innerHeight;
    target = room > 0 ? Math.min(scrollY / room, 1) : 0;
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  travel = target;

  const resize = new ResizeObserver(fit);
  resize.observe(host);
  const theme = new MutationObserver(() => {
    paint();
    if (still) renderer.render(scene, camera);
  });
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-art'] });
  // Its textures may land after the still frame was drawn.
  const redraw = still ? setTimeout(() => renderer.render(scene, camera), 1500) : undefined;
  const leave = enlist({
    backdrop: true,
    wants: () => !still,
    full: () => false,
    setActive(on) {
      active = on;
      if (on) fps.resume();
      else fps.pause();
    },
  });

  Object.assign(window, {
    __universe: { still, travel: () => travel, bodies: () => Object.values(fps.entities).filter((e) => e !== slab && 'body' in e).map((e) => e.three.position.y) },
  });

  return {
    ready,
    dispose() {
      clearTimeout(redraw);
      leave();
      removeEventListener('scroll', onScroll);
      resize.disconnect();
      theme.disconnect();
      disposeGame(el);
      renderer.forceContextLoss();
      el.remove();
    },
  };
}
