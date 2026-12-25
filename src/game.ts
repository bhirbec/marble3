import * as THREE from 'three';
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import Stats from 'three/addons/libs/stats.module.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

import { createHud, type Hud } from './hud';

// A renderer with no physics: nothing here imports Bullet, so a page that only draws never loads its WebAssembly.
// Maps a game's container element back to its BaseGame. The element is also tagged
// data-game-root so disposeGame() can find a container nested inside a wrapper element.
const gameByElement = new WeakMap<HTMLElement, BaseGame>();

/**
 * Stops and tears down the game whose container is `root`, and any nested under it: the render
 * loop, the renderer and, for an `FPS`, every entity and the physics world. Safe to call twice.
 */
export const disposeGame = (root: HTMLElement) => {
  gameByElement.get(root)?.dispose();
  root.querySelectorAll<HTMLElement>('[data-game-root]').forEach((el) => gameByElement.get(el)?.dispose());
};

/**
 * What `Game` and `FPS` share: a WebGL renderer sized to the window, a scene, an orbit camera, a
 * HUD and a layer for in-world HTML labels. Use one of the two subclasses. Their `start()` returns
 * the element to mount, and `dispose()` (or `disposeGame`) must be called when it is unmounted, or
 * the render loop keeps running.
 */
export class BaseGame {
  renderer: THREE.WebGLRenderer;
  /**
   * Draws in-world HTML (`SpeechBubble`) over the canvas. `FPS` renders it every frame; `Game`
   * does not, so a `Game` scene that uses bubbles must call `labelRenderer.render(scene, camera)`
   * from `onFrame`.
   */
  labelRenderer: CSS2DRenderer;
  /** Frame-rate meter, updated every frame. Append `stats.dom` to show it. */
  stats: Stats;
  /** The orbit camera a `Game` renders through. An `FPS` renders through its player's camera instead. */
  camera: THREE.PerspectiveCamera;
  hud: Hud;
  /** Orbit controls on `camera`. `FPS.start()` disables them. */
  orbit: OrbitControls;
  scene: THREE.Scene;
  // The window 'resize' handler installed by start() — kept so dispose() can remove it.
  protected onWindowResize?: () => void;
  protected disposed = false;
  /**
   * `FPS` only. Draws the frame in place of `renderer.render(scene, camera)`, to route it through
   * a post-processing composer.
   */
  renderFrame?: (scene: THREE.Scene, camera: THREE.Camera) => void;
  /**
   * `FPS` only. A fixed camera the frame and the in-world labels are drawn through instead of the
   * player's, for a world watched from outside rather than played from inside.
   */
  viewCamera?: THREE.Camera;
  /** `FPS` only. Called after the engine has resized the renderer, the labels and the cameras. */
  onResizeHook?: (width: number, height: number) => void;
  /** `Game` only. Called every frame with the seconds since the last one. */
  onFrame?: (delta: number) => void;

  constructor() {
    // Set the renderer and background color
    this.renderer = new THREE.WebGLRenderer({ antialias: true});
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setClearColor(0x252525); // RGB(37, 37, 37) in hexadecimal
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // CSS2D label layer: a transparent DOM overlay aligned to the canvas that renders
    // in-world bubbles/labels (SpeechBubble). pointer-events:none so it never blocks
    // the canvas; interactive bubbles re-enable pointer-events on their own element.
    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.setSize(window.innerWidth, window.innerHeight);
    this.labelRenderer.domElement.style.position = 'absolute';
    this.labelRenderer.domElement.style.top = '0';
    this.labelRenderer.domElement.style.left = '0';
    this.labelRenderer.domElement.style.pointerEvents = 'none';

    // Create a scene
    this.scene = new THREE.Scene();

    // Camera and orbit controls
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 4000);
    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);

    // Add stats
    this.stats = new Stats();
    this.hud = createHud();
  }

  /** Builds the element `start()` returns: the canvas and the label layer, tagged `data-game-root`. */
  createContainer() : HTMLElement {
    const div = document.createElement('div');
    div.style.position = 'absolute';
    div.style.width = '100%';
    div.style.height = '100%';
    div.style.top = '0';
    div.style.left = '0';
    div.appendChild(this.renderer.domElement);
    div.appendChild(this.labelRenderer.domElement);
    div.setAttribute('data-game-root', '');
    gameByElement.set(div, this);
    return div;
  }

  /** Stops the render loop and releases the renderer, the controls, the HUD and the resize listener. Idempotent. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    if (this.onWindowResize) {
      window.removeEventListener('resize', this.onWindowResize);
      this.onWindowResize = undefined;
    }
    this.orbit.dispose();
    this.hud.dispose();
    this.renderer.dispose();
  }
}

/**
 * A scene viewed through an orbit camera, with no physics and no player: a board game, a model
 * viewer. Add objects to `scene`, animate them from `onFrame`, and mount what `start()` returns.
 */
export class Game extends BaseGame {
  /**
   * Starts rendering and returns the element to mount (canvas and HUD). The camera orbits the
   * point (`x`, 0, `z`), starting 25 units from it along −x at height `y`.
   */
  start(x: number, y: number , z: number) : HTMLElement {
    let previousTime = performance.now();

    // Position the camera
    this.camera.position.set(x - 25, y, z)

    // Position orbit controls
    this.orbit.target.set(x, 0, z);
    this.orbit.update();

    // Render the scene
    this.renderer.setAnimationLoop(() => {
      const currentTime = performance.now();
      const delta = (currentTime - previousTime) / 1000;
      this.onFrame?.(delta);
      this.stats.update();
      this.renderer.render(this.scene, this.camera);
      previousTime = currentTime;
    });

    // Handle window resize events
    this.onWindowResize = () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', this.onWindowResize);

    // Same container contract as FPS.start(): the HUD ships with the game element, so
    // callers never have to append hud.root themselves.
    const el = this.createContainer();
    el.appendChild(this.hud.root);
    return el;
  }
}
