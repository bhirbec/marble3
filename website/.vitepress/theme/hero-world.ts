import * as THREE from 'three';

import { FPS, disposeGame } from 'wasmotion';
import { btVector3, destroy } from 'wasmotion/bullet';
import { GraphicEntity, type PhysicEntity } from 'wasmotion/entity';
import { Box, Icosahedron, Sphere } from 'wasmotion/object';
import { defaultLights } from 'wasmotion/lights';

/* The homepage backdrop: a real Wasmotion world where boxes, balls and icosahedra rain onto a
   slab, collide and settle while the camera circles slowly, framed so the pile sits clear of the
   hero text. It takes no input. `still` (reduced motion) simulates the first seconds up front and
   draws one frame. */

/** Enough for a backdrop under a scrim; a 3x phone would otherwise draw nine pixels per one shown. */
const MAX_PIXEL_RATIO = 1.5;
const SLAB = 9;
const MAX_BODIES = 60;
const SHRINK_SECONDS = 0.5;

export type HeroWorld = { dispose(): void };

// Seeded, so the still frame and screenshots are the same pile every time.
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const themeColor = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/** Drops a body every so often and shrinks the oldest away, so the pile never outgrows the slab. */
class Rain extends GraphicEntity {
  private bodies: { entity: PhysicEntity; shrink: number }[] = [];
  private clock = 0;
  private spin = new btVector3(0, 0, 0);

  constructor(
    private fps: FPS,
    private random: () => number,
    private materials: THREE.Material[],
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
      if (b.shrink < 0 && (i < alive - MAX_BODIES || b.entity.three.position.y < -12)) b.shrink = 0;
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

export function mountHeroWorld(host: HTMLElement, { still }: { still: boolean }): HeroWorld {
  const fps = new FPS();
  const { renderer, scene, camera } = fps;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));

  const paint = () => {
    const bg = new THREE.Color(themeColor('--vp-c-bg', '#ffffff'));
    scene.background = bg;
    scene.fog = new THREE.Fog(bg, 18, 42);
  };
  paint();
  scene.add(defaultLights({ shadowExtent: SLAB, shadowNormalBias: 0 }));

  const slab = new Box({
    mass: 0,
    width: SLAB,
    height: 0.6,
    depth: SLAB,
    material: new THREE.MeshStandardMaterial({ color: 0x8f86c9, roughness: 0.9 }),
  });
  slab.position = new THREE.Vector3(0, -0.3, 0);
  fps.add(slab);
  const grid = new THREE.GridHelper(SLAB, 9, 0xffffff, 0xffffff);
  (grid.material as THREE.Material).opacity = 0.25;
  (grid.material as THREE.Material).transparent = true;
  grid.position.y = 0.01;
  scene.add(grid);

  const material = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
  const rain = new Rain(fps, rng(1316), [material('#654ff0'), material('#8b7bff'), material('#0d8a6f'), material('#63e0bf'), material('#f2f1fb')]);
  fps.add(rain);

  let visible = true;
  const born = performance.now();
  const aim = (seconds: number) => {
    const angle = 0.7 + seconds * 0.06;
    camera.position.set(Math.cos(angle) * 17, 7 + Math.sin(seconds * 0.1), Math.sin(angle) * 17);
    camera.lookAt(0, 1.2, 0);
  };
  fps.renderFrame = (s, c) => {
    if (!visible) return;
    if (!still) aim((performance.now() - born) / 1000);
    renderer.render(s, c);
  };

  const fit = () => {
    const [w, h] = [host.clientWidth, host.clientHeight];
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.fov = THREE.MathUtils.clamp(76 - 16 * camera.aspect, 40, 62);
    // Wide screens keep the pile right of the text; tall ones keep it under the text.
    if (camera.aspect > 1.1) camera.setViewOffset(w, h, -w * 0.27, 0, w, h);
    else camera.setViewOffset(w, h, 0, -h * 0.22, w, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    fps.labelRenderer.setSize(w, h);
    if (still) renderer.render(scene, camera);
  };
  fps.onResizeHook = fit;

  const el = fps.start({ camera });
  host.appendChild(el);
  aim(0);

  if (still) renderer.setAnimationLoop(null);
  // The rain's first seconds, a drop every 27 steps, then 4 seconds to settle: a pile from the first frame.
  const drops = still ? 30 : 12;
  for (let step = 0; step < drops * 27 + 240; step++) {
    if (step % 27 === 0 && step < drops * 27) rain.drop();
    fps.world.stepSimulation(1 / 60, 1, 1 / 60);
  }
  fps.update(0);
  fit();

  const resize = new ResizeObserver(fit);
  resize.observe(host);
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (still) return;
    if (visible) fps.resume();
    else fps.pause();
  });
  seen.observe(host);
  const theme = new MutationObserver(() => {
    paint();
    if (still) renderer.render(scene, camera);
  });
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  Object.assign(window, {
    __heroWorld: { still, bodies: () => Object.values(fps.entities).filter((e) => e !== slab && 'body' in e).map((e) => e.three.position.y) },
  });

  return {
    dispose() {
      resize.disconnect();
      seen.disconnect();
      theme.disconnect();
      disposeGame(el);
      el.remove();
    },
  };
}
