import type * as THREE from 'three';
import type { BaseGame, FPS } from 'wasmotion';
import { Player, type PlayerOptions } from 'wasmotion/player';

// Player puts the camera 1.1 above its capsule's centre (player.ts, eyeOffset).
const EYE_ABOVE_CENTRE = 1.1;

/* The one contract every example directory exports, as `mount`. The site's gallery stage
   (.vitepress/theme/gallery/stage.ts) sizes the returned game to its box, pauses it off screen
   and drives `tour` until someone takes over with `play`. See README.md beside this file. */

export interface ExampleOptions {
  /** prefers-reduced-motion: build the scene, but expect to be shown as one still frame. */
  still: boolean;
}

export interface ExampleWorld {
  /** The FPS or Game the example built; the stage resizes and pauses it. */
  game: BaseGame;
  /** What `game.start()` returned. */
  element: HTMLElement;
  /** The camera the loop draws through. */
  camera: THREE.PerspectiveCamera;
  /** Moves the camera while nobody is playing, `seconds` since the stage started. */
  tour?(seconds: number): void;
  /** Hands the world to a person (adds the player). Returns what gives it back. */
  play?(): () => void;
  /** Anything `disposeGame` does not free. */
  dispose?(): void;
}

export type MountExample = (options: ExampleOptions) => ExampleWorld;

/** The usual `play` for an FPS example: a Player standing where the tour camera is, removed again on
    return. `withPlayer` wires the example's own rules to it and returns their undoing. */
export const playerAtCamera =
  (
    fps: FPS,
    camera: THREE.PerspectiveCamera,
    options: Omit<PlayerOptions, 'camera'> = {},
    withPlayer?: (player: Player) => (() => void) | void,
  ) =>
  (): (() => void) => {
    const player = new Player({ camera, ...options });
    player.position = camera.position.clone().setY(camera.position.y - EYE_ABOVE_CENTRE);
    player.three.visible = false; // its red wireframe capsule is a debug body, seen when you look down
    fps.add(player);
    const release = withPlayer?.(player);
    return () => {
      release?.();
      fps.remove(player);
    };
  };

/** A third-party work an example ships (its credits.ts), credited as the licence asks. */
export type Credit = {
  /** What it is in the example. */
  work: string;
  /** The credit line, worded as the licensor asks. */
  credit: string;
  source: string;
  license: string;
  licenseUrl: string;
  /** What was changed, when the licence asks to say so. */
  changes?: string;
  /** The licensor wants the credit on screen with the picture, not only behind the Credits button. */
  onScreen?: boolean;
};
