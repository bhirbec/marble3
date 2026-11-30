import { disposeGame, type FPS } from 'wasmotion';

import type { ExampleWorld, MountExample } from '../../../demos/example';
import { enlist, oneAtATime, rebalance } from './budget';

/* Runs one example inside a box on the page instead of over the window. The engine sizes itself
   to the window and listens on the document, so the stage: resizes the renderer to the box after
   every engine resize, draws only while the budget allows, keeps the page scrollable (no
   touch-action: none, no wheel zoom) and adds the player only in full mode, where the stage covers
   the viewport and the player's document-level keys, pointer lock and touch stick belong to it. */

const MAX_PIXEL_RATIO = 1.5;
const STILL_SECONDS = 1.2;
const coarse = () => matchMedia('(pointer: coarse)').matches;

export type StageEvents = {
  /** Called whenever full, running or the boot state changes. */
  change(state: { full: boolean; running: boolean; ready: boolean }): void;
};

export type Stage = {
  readonly world: ExampleWorld;
  readonly playable: boolean;
  toggleFull(): void;
  setPaused(paused: boolean): void;
  dispose(): void;
};

const isFps = (game: ExampleWorld['game']): game is FPS => 'world' in game;

export async function mountStage(host: HTMLElement, mount: MountExample, still: boolean, events: StageEvents): Promise<Stage> {
  let ready = false;
  let world!: ExampleWorld;
  await oneAtATime(async () => {
    world = mount({ still });
    const { game } = world;
    if (!isFps(game)) return;
    // The loading screen pauses the FPS until its assets land, then resumes it: that resume is
    // the cover lifting.
    await new Promise<void>((done) => {
      const resume = game.resume.bind(game);
      game.resume = () => { resume(); done(); };
      if (!game.paused) done();
      setTimeout(done, 8000);
    });
  });
  const { game, element, camera } = world;
  const { renderer } = game;
  const canvas = renderer.domElement;
  if (isFps(game)) game.pause(); // until the budget says otherwise
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
  host.appendChild(element);

  let visible = false;
  let paused = still;
  let full = false;
  let active = false;
  let stopPlay: (() => void) | undefined;
  // Once someone has played, the camera stays where they left it.
  let played = false;
  let clock = 0;
  let last = performance.now();
  let stillLeft = STILL_SECONDS;
  const emit = () => events.change({ full, running: active, ready });

  // Draw (and tour) only while active; a still example gets its first moments, then stops.
  const draw = renderer.render.bind(renderer);
  renderer.render = (scene, view) => {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!active && stillLeft <= 0) return;
    if (!active) stillLeft -= dt;
    else clock += dt;
    if (!played) world.tour?.(still && !active ? 0 : clock);
    draw(scene, view);
  };

  const fit = () => {
    const [w, h] = [host.clientWidth, host.clientHeight];
    if (!w || !h) return;
    for (const c of new Set([camera, game.camera])) {
      c.aspect = w / h;
      c.updateProjectionMatrix();
    }
    renderer.setSize(w, h);
    game.labelRenderer.setSize(w, h);
    // Resizing clears the canvas; a paused stage draws once more so it is not left blank.
    stillLeft = Math.max(stillLeft, 0.05);
  };
  const resizeHook = game.onResizeHook;
  game.onResizeHook = (w, h) => { resizeHook?.(w, h); fit(); };

  // Orbit scenes: drag to turn on a mouse inline; zoom and touch only when the stage owns the screen.
  const controls = () => {
    canvas.style.touchAction = full ? 'none' : 'pan-y';
    if (isFps(game)) return;
    game.orbit.enabled = full || !coarse();
    game.orbit.enableZoom = full;
  };

  const setActive = (on: boolean) => {
    if (on === active) return;
    active = on;
    if (isFps(game)) {
      if (on) game.resume();
      else game.pause();
    }
    emit();
  };

  const lock = () => {
    if (!stopPlay || coarse() || document.pointerLockElement) return;
    const res = (document.body.requestPointerLock as () => Promise<void> | undefined)();
    res?.catch?.(() => {});
  };

  const enter = () => {
    full = true;
    host.classList.add('is-full');
    document.documentElement.classList.add('wm-stage-open');
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
    if (world.play) {
      played = true;
      stopPlay = world.play();
      lock();
    }
    controls();
    fit();
    rebalance();
    emit();
  };

  const leave = () => {
    if (!full) return;
    full = false;
    stopPlay?.();
    stopPlay = undefined;
    if (document.pointerLockElement) document.exitPointerLock();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    host.classList.remove('is-full');
    document.documentElement.classList.remove('wm-stage-open');
    controls();
    fit();
    rebalance();
    emit();
  };

  // The grant can land after the reader already left full mode: give it back. Either way the window
  // just changed size, and the engine has resized the renderer to it.
  const onFullscreen = () => {
    if (!document.fullscreenElement) leave();
    else if (!full) document.exitFullscreen().catch(() => {});
    requestAnimationFrame(fit);
  };
  // Without the Fullscreen API (iPhone) full mode is only the fixed box, so Escape is ours.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && full && !document.fullscreenElement && !document.pointerLockElement) leave();
  };
  document.addEventListener('fullscreenchange', onFullscreen);
  document.addEventListener('keydown', onKey);
  canvas.addEventListener('click', lock);

  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    rebalance();
  }, { threshold: 0.15 });
  seen.observe(host);
  const resize = new ResizeObserver(fit);
  resize.observe(host);
  const leaveBudget = enlist({ wants: () => visible && !paused, full: () => full, setActive });

  controls();
  fit();
  ready = true;
  emit();
  // For the site's browser checks, as __universe is for the homepage.
  const hook = window as unknown as { __stages?: ExampleWorld[] };
  (hook.__stages ??= []).push(world);

  return {
    world,
    playable: !!world.play,
    toggleFull: () => (full ? leave() : enter()),
    setPaused(p) {
      paused = p;
      rebalance();
      emit();
    },
    dispose() {
      leave();
      leaveBudget();
      hook.__stages?.splice(hook.__stages.indexOf(world), 1);
      seen.disconnect();
      resize.disconnect();
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('keydown', onKey);
      canvas.removeEventListener('click', lock);
      world.dispose?.();
      disposeGame(element);
      renderer.forceContextLoss();
      element.remove();
    },
  };
}
