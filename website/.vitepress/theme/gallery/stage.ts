import { disposeGame, type FPS } from 'marble3';
import { LookAtCursor } from 'marble3/cursor';
import { restoreInput, suspendInput } from 'marble3/input-lock';
import { Player, TOUCH_ENABLED } from 'marble3/player';

import type { ExampleWorld, MountExample } from '../../../demos/example';
import { enlist, oneAtATime, rebalance } from './budget';

/* Runs one example inside a box instead of over the window. The engine sizes itself to the window
   and listens on the document, so the stage resizes the renderer to the box after every engine
   resize, and splits the two uses apart:
   - 'preview', a scene on a page: it tours, takes no input (no player, no orbit, no HUD), keeps the
     page scrollable and draws only while the budget allows;
   - 'play', the dedicated play page: it runs alone, frozen on the tour's first pose until
     `start()`, which adds the player (its keys, pointer lock and touch stick listen on the whole
     document, which that page is) or frees the orbit, and takes the pointer. */

const MAX_PIXEL_RATIO = 1.5;
const STILL_SECONDS = 1.2;

/** Whether the engine gives a Player touch controls here: what a play page should explain. */
export const TOUCH = TOUCH_ENABLED;

export type StageMode = 'preview' | 'play';

export type Stage = {
  readonly world: ExampleWorld;
  /** Play mode: begins the game. Call it from a click or a key press, which the pointer lock needs. */
  start(): void;
  /** Play mode, once started: freezes the game and frees the pointer, or sets the game going again. */
  hold(on: boolean): void;
  /** Asks for the pointer lock a first-person game is played with. Needs a click, as `start()` does. */
  takePointer(): void;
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
  let started = !play;
  let held = false;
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
  // An orbit scene turns and zooms, and animates itself, only once it has been started.
  const orbits = !isFps(game);
  const frame = game.onFrame;
  const freeOrbit = (on: boolean) => {
    if (!orbits) return;
    game.orbit.enabled = on;
    game.orbit.enableZoom = on;
    if (play) game.onFrame = on ? frame : undefined;
  };
  freeOrbit(false);
  // A preview shows no HUD; on the play page it appears with the game, under the page's own bar.
  const hudDisplay = game.hud.root.style.display;
  if (play) game.hud.root.style.top = '52px';
  game.hud.root.style.display = 'none';
  // The tour's first pose is where play starts: the player is put down at the camera.
  if (play) world.tour?.(0);
  let stopPlay: (() => void) | undefined;

  const sync = () => {
    if (!isFps(game)) return;
    if (active && started && !held) game.resume();
    else game.pause();
  };
  const setActive = (on: boolean) => {
    if (on === active) return;
    active = on;
    sync();
  };

  const lock = () => {
    if (!stopPlay || held || TOUCH_ENABLED || document.pointerLockElement) return;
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
  // For the site's browser checks, as __hero is for the homepage.
  const hook = window as unknown as { __stages?: ExampleWorld[] };
  (hook.__stages ??= []).push(world);

  // What hold() took from the player, to give back: nothing if a card of the game's own had it.
  let taken: { player: Player; cursor?: LookAtCursor } | undefined;
  const touchControls = () => document.querySelectorAll<HTMLElement>('[data-testid="stick-left"], [data-testid="jump-btn"]');

  return {
    world,
    start() {
      if (started) return;
      started = true;
      game.hud.root.style.display = hudDisplay;
      freeOrbit(true);
      stopPlay = world.play?.();
      sync();
      lock();
    },
    hold(on) {
      if (!play || !started || on === held) return;
      held = on;
      if (isFps(game)) {
        const entities = Object.values(game.entities);
        const player = entities.find((e): e is Player => e instanceof Player);
        if (on && player?.inputController.enabled) {
          taken = { player, cursor: entities.find((e): e is LookAtCursor => e instanceof LookAtCursor) };
          suspendInput(taken.player, taken.cursor);
        } else if (!on && taken) {
          restoreInput(taken.player, taken.cursor);
          taken = undefined;
        }
      }
      // The engine puts its stick and jump button on the body, over everything on this page.
      for (const el of touchControls()) el.style.visibility = on ? 'hidden' : '';
      freeOrbit(!on);
      sync();
    },
    takePointer: lock,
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
