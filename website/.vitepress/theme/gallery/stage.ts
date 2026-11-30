import { disposeGame, type FPS } from 'wasmotion';

import type { ExampleWorld, MountExample } from '../../../demos/example';
import { enlist, oneAtATime, rebalance } from './budget';

/* Runs one example inside a box instead of over the window. The engine sizes itself to the window
   and listens on the document, so the stage resizes the renderer to the box after every engine
   resize, and splits the two uses apart:
   - 'preview', a scene on a page: it tours, takes no input (no player, no orbit, no HUD), keeps the
     page scrollable and draws only while the budget allows;
   - 'play', the dedicated play page: the player is added at once (its keys, pointer lock and touch
     stick listen on the whole document, which that page is), orbit scenes zoom, and it runs alone. */

const MAX_PIXEL_RATIO = 1.5;
const STILL_SECONDS = 1.2;
const coarse = () => matchMedia('(pointer: coarse)').matches;

export type StageMode = 'preview' | 'play';

export type Stage = {
  readonly world: ExampleWorld;
  dispose(): void;
};

const isFps = (game: ExampleWorld['game']): game is FPS => 'world' in game;

export async function mountStage(host: HTMLElement, mount: MountExample, mode: StageMode, still: boolean): Promise<Stage> {
  const play = mode === 'play';
  let world!: ExampleWorld;
  await oneAtATime(async () => {
    world = mount({ still: still && !play });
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
  let active = false;
  let clock = 0;
  let last = performance.now();
  let stillLeft = STILL_SECONDS;

  // Draw (and tour) only while active; a still preview gets its first moments, then stops.
  const draw = renderer.render.bind(renderer);
  renderer.render = (scene, view) => {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!active && stillLeft <= 0) return;
    if (!active) stillLeft -= dt;
    else clock += dt;
    if (!play) world.tour?.(still && !active ? 0 : clock);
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

  canvas.style.touchAction = play ? 'none' : 'pan-y';
  if (!isFps(game)) {
    game.orbit.enabled = play;
    game.orbit.enableZoom = play;
  }
  // A preview shows no HUD; on the play page it starts under the page's own bar.
  if (play) game.hud.root.style.top = '52px';
  else game.hud.root.style.display = 'none';
  // The tour's first pose is where play starts: the player is put down at the camera.
  if (play) world.tour?.(0);
  const stopPlay = play ? world.play?.() : undefined;

  const setActive = (on: boolean) => {
    if (on === active) return;
    active = on;
    if (isFps(game)) {
      if (on) game.resume();
      else game.pause();
    }
  };

  const lock = () => {
    if (!stopPlay || coarse() || document.pointerLockElement) return;
    const res = (document.body.requestPointerLock as () => Promise<void> | undefined)();
    res?.catch?.(() => {});
  };
  canvas.addEventListener('click', lock);

  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    rebalance();
  }, { threshold: 0.15 });
  seen.observe(host);
  const resize = new ResizeObserver(fit);
  resize.observe(host);
  const leaveBudget = enlist({ wants: () => visible && (play || !still), full: () => play, setActive });

  fit();
  // For the site's browser checks, as __universe is for the homepage.
  const hook = window as unknown as { __stages?: ExampleWorld[] };
  (hook.__stages ??= []).push(world);

  return {
    world,
    dispose() {
      stopPlay?.();
      if (document.pointerLockElement) document.exitPointerLock();
      leaveBudget();
      hook.__stages?.splice(hook.__stages.indexOf(world), 1);
      seen.disconnect();
      resize.disconnect();
      canvas.removeEventListener('click', lock);
      world.dispose?.();
      disposeGame(element);
      renderer.forceContextLoss();
      element.remove();
    },
  };
}
