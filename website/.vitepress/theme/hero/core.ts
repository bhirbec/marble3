import { WebGLRenderer } from 'three';

import { enlist, rebalance } from '../gallery/budget';

/* The homepage hero's stage: one canvas and one renderer for all six art directions, each of
   which is a scene module (scenes/<art>.ts) loaded when its direction is chosen. A scene draws its
   first frame with Three alone; the engine's Bullet (phys.ts, 1.2 MB with its WASM) is fetched
   after that frame and the scene comes alive when it lands. */

export type Phys = typeof import('./phys');

export type HeroContext = {
  renderer: WebGLRenderer;
  /** `(pointer: coarse)`: fewer bodies, lower resolution. */
  coarse: boolean;
  /** prefers-reduced-motion: the scene is one composed frame and never asks for physics. */
  still: boolean;
  /** A --m3-* token of the page, so each style and light/dark colours its own scene. */
  css(name: string, fallback: string): string;
  dark(): boolean;
  physics(): Promise<Phys>;
  /** The pointer over the hero, -1..1 from its centre; `active` for a few seconds after it moved. */
  pointer: { x: number; y: number; active: boolean };
  /** One line of live figures, shown by the styles that have a readout. */
  readout(text: string): void;
};

export type HeroScene = {
  resize(width: number, height: number): void;
  /** The page's colours changed (light/dark). */
  paint(): void;
  /** Advance by `dt` seconds and draw. */
  frame(dt: number, time: number): void;
  /** A click or tap on the hero that hit no control, at -1..1 from its centre. */
  tap?(x: number, y: number): void;
  dispose(): void;
};

export type MountScene = (ctx: HeroContext) => HeroScene;

const scenes = import.meta.glob<{ mount: MountScene }>('./scenes/*.ts');

/** Hero canvases can be the whole viewport: past this many pixels the resolution drops instead. */
const MAX_PIXELS = 2.6e6;
const POINTER_IDLE_MS = 4000;

export type Hero = { dispose(): void };

export function mountHero(host: HTMLElement, readoutEl: HTMLElement | undefined, onState: (state: 'live' | 'still' | 'lost') => void): Hero {
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  host.appendChild(canvas);

  let scene: HeroScene | undefined;
  let art = '';
  let loading = 0;
  let disposed = false;
  let visible = true;
  let active = false;
  let raf = 0;
  let last = 0;
  let time = 0;
  let size = [0, 0];
  let physics: Promise<Phys> | undefined;
  const pointer = { x: 0, y: 0, active: false };
  let pointerAt = 0;

  const ctx: HeroContext = {
    renderer,
    coarse,
    still,
    css: (name, fallback) => getComputedStyle(root).getPropertyValue(name).trim() || fallback,
    dark: () => root.classList.contains('dark'),
    physics: () => (physics ??= import('./phys').then((phys) => (performance.mark('m3-hero-physics'), phys))),
    pointer,
    readout: (text) => { if (readoutEl && readoutEl.textContent !== text) readoutEl.textContent = text; },
  };

  const fit = () => {
    const [w, h] = [host.clientWidth, host.clientHeight];
    if (!w || !h) return;
    size = [w, h];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.5 : 2, Math.sqrt(MAX_PIXELS / (w * h))));
    renderer.setSize(w, h, false);
    scene?.resize(w, h);
    if (!active) draw(0);
  };

  const draw = (dt: number) => {
    if (!scene || !size[0]) return;
    time += dt;
    scene.frame(dt, time);
  };

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (pointer.active && now - pointerAt > POINTER_IDLE_MS) pointer.active = false;
    draw(dt);
  };

  const setActive = (on: boolean) => {
    if (on === active) return;
    active = on;
    cancelAnimationFrame(raf);
    if (!on) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };

  const show = async (id: string) => {
    const load = scenes[`./scenes/${id}.ts`];
    if (!load || disposed) return;
    const turn = ++loading;
    const { mount } = await load();
    if (disposed || turn !== loading) return;
    scene?.dispose();
    // A scene may leave its own state on the shared renderer.
    renderer.setRenderTarget(null);
    renderer.shadowMap.enabled = false;
    renderer.clear();
    ctx.readout('');
    art = id;
    time = 0;
    scene = mount(ctx);
    if (size[0]) scene.resize(size[0], size[1]);
    draw(0);
    onState(still ? 'still' : 'live');
    if (!still) performance.mark('m3-hero-first-frame');
  };

  const onPointer = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    pointer.active = true;
    pointerAt = performance.now();
    if (e.type === 'pointerdown' && !(e.target as Element).closest?.('a, button, select, input, label, code, summary')) scene?.tap?.(pointer.x, pointer.y);
  };
  addEventListener('pointermove', onPointer, { passive: true });
  addEventListener('pointerdown', onPointer, { passive: true });

  const resize = new ResizeObserver(fit);
  resize.observe(host);
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    rebalance();
  });
  seen.observe(host);
  const theme = new MutationObserver(() => {
    const id = root.dataset.art ?? '';
    if (id !== art) void show(id);
    else {
      scene?.paint();
      if (!active) draw(0);
    }
  });
  theme.observe(root, { attributes: true, attributeFilter: ['class', 'data-art'] });

  const onLost = (e: Event) => {
    e.preventDefault();
    setActive(false);
    onState('lost');
  };
  const onRestored = () => {
    art = '';
    void show(root.dataset.art ?? '');
    rebalance();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  const leave = enlist({ backdrop: true, wants: () => visible && !still && !!scene, full: () => false, setActive });

  fit();
  void show(root.dataset.art ?? '').then(() => rebalance());

  // For the site's browser checks.
  Object.assign(window, { __hero: { art: () => art, active: () => active, physics: () => !!physics, renderer } });

  return {
    dispose() {
      disposed = true;
      setActive(false);
      leave();
      removeEventListener('pointermove', onPointer);
      removeEventListener('pointerdown', onPointer);
      resize.disconnect();
      seen.disconnect();
      theme.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      scene?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
