import * as THREE from 'three';
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import Stats from 'three/addons/libs/stats.module.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

import * as bullet from './bullet';
import { CreatePhysics } from './physics';
import { createHud, type Hud } from './hud';
import { mountLoadingScreen } from './loading';
import { Player } from './player';

import { PhysicEntity, GraphicEntity, CharacterEntity, PhysicsRegistrable, EntityShape } from './entity';

// PhysicEntity and CharacterEntity implement PhysicsRegistrable to wire themselves
// into / out of a world. GraphicEntity-only entities (cursors, sky…) don't, so we
// duck-type rather than register them.
const isPhysicsRegistrable = (e: unknown): e is PhysicsRegistrable =>
  typeof (e as PhysicsRegistrable | undefined)?.registerPhysics === 'function';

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

/**
 * A world with physics, played from inside: a Bullet world stepped every frame, entities added
 * with `add()`, and a loading screen that keeps the world paused until its assets have arrived.
 *
 * Construct it before loading any asset (the loading screen counts loads from that moment), add
 * the entities, then mount what `start()` returns.
 */
export class FPS extends BaseGame {
  /** The Bullet world. Entities put their bodies in it through `add()`. */
  world: bullet.btDiscreteDynamicsWorld;

  /** The fixed physics step, in seconds. */
  timeStep: number = 1 / 60;
  /**
   * The most physics steps run in one frame. Below about 30 fps the simulation falls behind real
   * time (slow motion) instead of spending ever more of each frame catching up: at 10, a slow
   * frame asked for more steps, which made the next frame slower still, until the page froze.
   */
  maxSubSteps: number = 2;
  /** The longest frame time, in seconds, handed to the physics, so a stall is not replayed in one frame. */
  maxStepDelta: number = 0.1;
  /**
   * While true, physics and entity updates are skipped and the scene still renders. The loading
   * screen holds it true until the world's assets have settled.
   */
  paused: boolean = false;

  /** Every entity in the world, by id. */
  entities: { [id: string]: PhysicEntity | GraphicEntity | Player } = {};

  // Frees the world + its native sub-objects; called from dispose().
  private disposePhysics: () => void;
  // Hooked to the loading manager in the constructor, before any world code can request an
  // asset (see loading.ts on why timing matters). Its overlay joins the container in start().
  private loadingScreen: { overlay: HTMLElement; dismiss: () => void };

  constructor() {
    super();
    const physics = CreatePhysics();
    this.world = physics.world;
    this.disposePhysics = physics.dispose;
    this.loadingScreen = mountLoadingScreen(this);
  }

  /** Adds an entity to the scene and, when it owns physics bodies, to the world. */
  add(entity: PhysicEntity | GraphicEntity) {
    this.scene.add(entity.three);
    this.entities[entity.id] = entity;
    if (isPhysicsRegistrable(entity)) entity.registerPhysics(this.world); // wire into the world
  }

  /** Takes an entity out of the world and disposes it. It cannot be added again. */
  remove(entity: PhysicEntity | GraphicEntity) {
    // Remove from the world first (so the solver never holds a destroyed body), then free
    // the entity's resources (dispose() detaches its group from the scene + frees natives).
    if (isPhysicsRegistrable(entity)) entity.unregisterPhysics(this.world);
    delete this.entities[entity.id];
    entity.dispose();
  }

  /** Stops the loop, then removes and disposes every entity, then frees the physics world. Idempotent. */
  dispose() {
    if (this.disposed) return;
    // Loop first, so update() cannot touch a freed body; the world last, after its bodies.
    this.loadingScreen.dismiss();
    super.dispose();
    for (const id of Object.keys(this.entities)) this.remove(this.entities[id]);
    this.disposePhysics();
  }

  /** Freezes physics and entity updates. The scene keeps rendering. */
  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
  }

  /**
   * Starts the loop and returns the element to mount (canvas, HUD and loading screen). Pass the
   * `Player` to see through its camera, or `{ camera }` for a world nobody walks in.
   *
   * Entities are updated once before the first physics step, so terrain added before `start()`
   * is under the player when the world begins.
   */
  start(player: Player): HTMLElement;
  start(view: { camera: THREE.PerspectiveCamera }): HTMLElement;
  start(subject: Player | { camera: THREE.PerspectiveCamera }) : HTMLElement {
    const camera = subject.camera;

    // FPS worlds never use BaseGame's orbit interactions, whether the camera is a
    // walking player's or a fixed preview's, so disable them before the first frame.
    this.orbit.enabled = false;

    // The camera must be IN the scene graph or its children never render (three only
    // traverses from the scene root) — that's what draws camera-attached props like the
    // gun viewmodel or muzzle flash a game attaches. As a direct child of the root it has an
    // identity parent transform, so PointerLockControls' sole ownership of the world
    // orientation is preserved (the double-yaw bug that once forced unparenting it from
    // the body cannot recur here).
    this.scene.add(camera);

    // Terrain is just an entity now: games add it via fps.add() before start().
    // Tick once before the first frame so anything that materializes geometry
    // on update (e.g. streaming terrain building ground under the player) is in
    // place before physics steps — otherwise the player would fall through.
    this.update();

    // Render the scene
    let previousTime = performance.now();
    this.renderer.setAnimationLoop(() => {
      const currentTime = performance.now();
      const delta = (currentTime - previousTime) / 1000;

      if (!this.paused) {
        this.world.stepSimulation(Math.min(delta, this.maxStepDelta), this.maxSubSteps, this.timeStep);
        this.manageCollisions();
        this.update(delta);
      }

      this.stats.update();
      // Always render the first-person camera. Pressing Esc releases pointer
      // lock (mouse-look pauses until the next move/click) but no longer swaps
      // to the elevated overview camera.
      const view = this.viewCamera ?? camera;
      if (this.renderFrame) this.renderFrame(this.scene, view);
      else this.renderer.render(this.scene, view);
      this.labelRenderer.render(this.scene, view); // draw in-world bubbles/labels

      previousTime = currentTime;
    });

    // Handle window resize events
    this.onWindowResize = () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      if (camera !== this.camera) {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
      }
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.labelRenderer.setSize(window.innerWidth, window.innerHeight);
      this.onResizeHook?.(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', this.onWindowResize);

    // Cover the world with the loading screen (armed in the constructor) until its assets
    // have streamed in — the world stays paused (but rendering) underneath, so the
    // reveal is a complete scene instead of a black skybox with popping models.
    const el = this.createContainer();
    el.appendChild(this.hud.root);
    el.appendChild(this.loadingScreen.overlay);
    return el;
  }

  /** Calls `update(delta, this)` on every entity. The loop does it each frame while not paused. */
  update(delta: number = 0) {
    for (const entityId in this.entities) {
      this.entities[entityId].update?.(delta, this);
    }
  }

  // Store registered collision callbacks
  private collisionCallbacks: Map<string, (entity1: PhysicEntity | CharacterEntity | Player, entity2: PhysicEntity | CharacterEntity | Player) => void> = new Map();

  /**
   * Calls `callback` on every frame in which the two entities touch. One callback per pair:
   * registering the pair again, in either order, replaces it. The arguments arrive in Bullet's
   * order, which may not be the order registered.
   */
  registerCollisionCallback(entity1: PhysicEntity | CharacterEntity | Player, entity2: PhysicEntity | CharacterEntity | Player, callback: (entity1: PhysicEntity | CharacterEntity | Player, entity2: PhysicEntity | CharacterEntity | Player) => void): void {
    const key = this.generateKey(entity1, entity2);
    this.collisionCallbacks.set(key, callback);
  }

  /** Runs the registered collision callbacks for the current contacts. The loop calls it after each physics step. */
  manageCollisions() {
    // Nothing subscribed → skip the whole per-frame manifold scan. Otherwise we'd walk every contact
    // pair (potentially thousands in a dense pile) crossing into WASM for each just to match none — a
    // pure-waste O(contacts) pass. Worlds that register a callback still run it.
    if (this.collisionCallbacks.size === 0) return;

    const dispatcher = this.world.getDispatcher();
    const numManifolds = dispatcher.getNumManifolds();

    // Standard rigid body collisions
    for (let i = 0; i < numManifolds; i++) {
      const contactManifold = dispatcher.getManifoldByIndexInternal(i);
      const body1: bullet.btCollisionObject = contactManifold.getBody0();
      const body2: bullet.btCollisionObject = contactManifold.getBody1();

      // Mapping entities from btCollisionObject was challenging. Initially, we iterated over
      // all entities to match collision shapes (entity.body.getCollisionShape() === body1.getCollisionShape()),
      // which was inefficient. Attempts to use setUserPointer() for ID mapping were unreliable.
      // Ultimately, we implemented setEntityId/getEntityId for robust entity identification.

      const id1 = (body1.getCollisionShape() as EntityShape).getEntityId()
      const entity1 = this.entities[id1] as PhysicEntity | CharacterEntity

      const id2 = (body2.getCollisionShape() as EntityShape).getEntityId()
      const entity2 = this.entities[id2] as PhysicEntity | CharacterEntity;

      if (entity1 && entity2) {
        const key = this.generateKey(entity1, entity2);
        if (this.collisionCallbacks.has(key)) {
          const callback = this.collisionCallbacks.get(key);
          if (callback) {
            const numContacts = contactManifold.getNumContacts();
            // If there are no contacts, this may be a ghost object overlap. Ghost objects (like
            // Player or CharacterEntity with only a ghost) do not generate contact points in the
            // manifold.
            if (numContacts === 0) {
              callback(entity1, entity2);
              continue; // next manifold — don't abort the whole scan on a ghost overlap
            }

            for (let j = 0; j < numContacts; j++) {
              const pt = contactManifold.getContactPoint(j);
              if (pt.getDistance() < 0) {
                callback(entity1, entity2);
                break;
              }
            }
          }
        }
      }
    }
  }

  // Helper method to generate a unique key for entity pairs
  private generateKey(entity1: PhysicEntity | CharacterEntity | Player, entity2: PhysicEntity | CharacterEntity | Player): string {
    const idA = entity1.id;
    const idB = entity2.id;
    return idA < idB ? `${idA}-${idB}` : `${idB}-${idA}`;
  }
}

// ---------------------------------------------------------------------------------------
// Root barrel: the whole public surface, so a consumer can import everything from the
// package root without knowing the file layout. The per-module deep imports
// ('marble3/player', 'marble3/entity', …) keep working and stay the primary style here.
export * from './backdrop';
export * from './billboard';
export * from './bubble';
export * from './camera';
export * from './collectible';
export * from './cursor';
export * from './entity';
export * from './fullscreen';
export * from './hud';
export * from './input-lock';
export * from './inventory';
export * from './lights';
export * from './loading';
export * from './object';
export * from './orientation';
export * from './physics';
export * from './player';
export * from './skybox';
export * from './style';
export * from './terrain/grid';
export * from './terrain/voxels';
export * from './texture';
export * from './transition';
export * from './video-screen';
export * from './world-label';
