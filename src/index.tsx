import * as THREE from 'three';
// @ts-ignore
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import Stats from 'three/examples/jsm/libs/stats.module.js';

import { Ammo } from './ammo';
import { Player } from './player';

import { PhysicEntity, GraphicEntity, KinematicEntity } from './entity';
import { ITerrain } from './terrain';

// The look-at ray is always cast through the centre of the screen (the crosshair).
const SCREEN_CENTER = new THREE.Vector2(0, 0);

export class BaseGame {
  renderer: THREE.WebGLRenderer;
  stats: Stats;
  camera: THREE.PerspectiveCamera;
  orbit: OrbitControls;
  scene: THREE.Scene;

  constructor() {
    // Set the renderer and background color
    this.renderer = new THREE.WebGLRenderer({ antialias: true});
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setClearColor(0x252525); // RGB(37, 37, 37) in hexadecimal
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Create a scene
    this.scene = new THREE.Scene();

    // Camera and orbit controls
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 4000);
    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);

    // Add stats
    this.stats = new Stats();
  }

  createContainer() : HTMLElement {
    const div = document.createElement('div');
    div.style.position = 'absolute';
    div.style.width = '100%';
    div.style.height = '100%';
    div.style.top = '0';
    div.style.left = '0';
    div.appendChild(this.renderer.domElement);
    // div.appendChild(this.stats.dom);
    return div;
  }
};

export class Game extends BaseGame {
  start(x: number, y: number , z: number) : HTMLElement {
    // Position the camera
    this.camera.position.set(x - 25, y, z)

    // Position orbit controls
    this.orbit.target.set(x, 0, z);
    this.orbit.update();

    // Render the scene
    this.renderer.setAnimationLoop(() => {
      this.stats.update();
      this.renderer.render(this.scene, this.camera);
    });

    // Handle window resize events
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    return this.createContainer();
  }
};

export class FPS extends BaseGame {
  physics: Ammo.btDiscreteDynamicsWorld;

  timeStep: number = 1 / 60;
  maxSubSteps: number = 10; // Maximum number of steps to subdivide the delta time into
  paused: boolean = false;

  // entities is a hash of string to IEntity
  entities: { [id: string]: PhysicEntity | GraphicEntity | Player } = {};
  entitiesPositions: { [key: string]: { x: number, z: number} } = {};

  // Interaction subsystem: a ray cast from the screen centre (the crosshair —
  // a "look-at cursor") picks the entity directly under it; that entity receives
  // engine 'focus' / 'blur' / 'interact' events. A left click (or the legacy
  // interact key) fires 'interact'. Only one entity is "focused" at a time.
  player?: Player;
  private interactables = new Map<PhysicEntity | KinematicEntity, number>();
  private focused: PhysicEntity | KinematicEntity | null = null;
  private interacting = false;
  interactKey: string = 'KeyE';
  private raycaster = new THREE.Raycaster();
  private crosshair?: HTMLElement;
  maxInteractDistance = 30; // how far the look-at ray reaches (world units)

  constructor(physics: Ammo.btDiscreteDynamicsWorld) {
    super();
    this.physics = physics;

    // this.physics.setContactProcessedCallback(15);
  }

  /* Add an entity to the world. Entities that declare an `interactRange` (and
     have a world position) are automatically registered as interactable. */
  add(entity: PhysicEntity | GraphicEntity) {
    this.scene.add(entity.three);
    this.entities[entity.id] = entity;

    if (entity.interactRange !== undefined &&
        (entity instanceof PhysicEntity || entity instanceof KinematicEntity)) {
      this.interactables.set(entity, entity.interactRange);
      entity.three.userData.interactable = entity; // map a raycast hit back to the entity
    }
  }

  /* Remove an entity from the world. */
  remove(entity: PhysicEntity | GraphicEntity) {
    this.scene.remove(entity.three);

    if (entity instanceof PhysicEntity) {
      this.physics.removeRigidBody(entity.body);
    }

    if (entity instanceof PhysicEntity || entity instanceof KinematicEntity) {
      this.interactables.delete(entity);
      if (this.focused === entity) {
        this.focused.dispatchEvent({ type: 'blur' } as never);
        this.focused = null;
      }
    }

    delete this.entities[entity.id];
  }

  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
  }

  start(terrain: ITerrain, player: Player) : HTMLElement {
    this.player = player;

    // The home view is always first-person (player.camera). The BaseGame
    // orbit/overview camera is unused here, so disable it — otherwise it would
    // capture mouse drags on the canvas whenever the pointer is unlocked (e.g.
    // after pressing Esc) and quietly fight the controls.
    this.orbit.enabled = false;

    // Add terrain
    terrain.generate();
    this.scene.add(terrain.three);
    this.update(terrain);

    // Render the scene
    let previousTime = performance.now();
    this.renderer.setAnimationLoop(() => {
      let currentTime = performance.now();
      let delta = (currentTime - previousTime) / 1000;

      if (!this.paused) {
        this.physics.stepSimulation(delta, this.maxSubSteps, this.timeStep);
        this.manageCollisions();
        this.update(terrain, delta);
        this.updateFocus();
      }

      this.stats.update();
      // Always render the first-person camera. Pressing Esc releases pointer
      // lock (mouse-look pauses until the next move/click) but no longer swaps
      // to the elevated overview camera.
      this.renderer.render(this.scene, player.camera);

      previousTime = currentTime;
    });

    // Handle window resize events
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      player.camera.aspect = window.innerWidth / window.innerHeight;
      player.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // Legacy interact key (still works): trigger an interaction with the focused
    // entity. Ignored while an interaction is in progress so typing the key in a
    // dialog doesn't re-fire it.
    document.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.code === this.interactKey && !this.interacting && this.focused) {
        e.preventDefault();
        this.triggerInteract();
      }
    });

    const container = this.createContainer();
    this.crosshair = this.buildCrosshair();
    container.appendChild(this.crosshair);

    // Click the entity under the crosshair to interact (the raycast "cursor").
    // Clicking empty space engages pointer lock so you can look around.
    // NB: listen on `document`, not the canvas — while the pointer is locked the
    // browser targets mouse events at the locked element (document.body), which
    // would never bubble down to the canvas.
    document.addEventListener('mousedown', (e: MouseEvent) => {
      if (e.button !== 0 || this.interacting) return;
      if (this.focused) {
        this.triggerInteract();
      } else if (this.player?.inputController.enabled) {
        this.player.inputController.lock();
      }
    });

    return container;
  }

  /* The crosshair / look-at cursor (a small centred ring that enlarges and tints
     when an interactable is under it). pointer-events:none so it never eats clicks. */
  private buildCrosshair(): HTMLElement {
    const el = document.createElement('div');
    el.setAttribute('data-testid', 'crosshair');
    el.style.cssText = [
      'position:absolute', 'left:50%', 'top:50%',
      'width:10px', 'height:10px', 'margin:-5px 0 0 -5px',
      'border-radius:50%',
      'border:2px solid rgba(255,255,255,0.8)',
      'background:rgba(255,255,255,0.15)',
      'box-shadow:0 0 2px rgba(0,0,0,0.6)',
      'pointer-events:none', 'z-index:140',
      'transition:width .1s, height .1s, margin .1s, background .1s, border-color .1s',
    ].join(';');
    return el;
  }

  private setCrosshairActive(active: boolean) {
    const el = this.crosshair;
    if (!el) return;
    if (active) {
      el.style.width = '22px'; el.style.height = '22px'; el.style.margin = '-11px 0 0 -11px';
      el.style.background = 'rgba(90,209,255,0.25)';
      el.style.borderColor = 'rgba(90,209,255,0.95)';
    } else {
      el.style.width = '10px'; el.style.height = '10px'; el.style.margin = '-5px 0 0 -5px';
      el.style.background = 'rgba(255,255,255,0.15)';
      el.style.borderColor = 'rgba(255,255,255,0.8)';
    }
  }

  /* The entity currently in interaction range (nearest), or null. */
  focusedInteractable(): PhysicEntity | KinematicEntity | null {
    return this.focused;
  }

  /* Recompute the focused interactable by casting a ray through the screen centre
     (the crosshair). The first interactable mesh hit within maxInteractDistance
     becomes focused; 'blur'/'focus' are dispatched on change. */
  private updateFocus() {
    if (this.interacting || !this.player) {
      return;
    }

    const camera = this.player.camera;
    camera.updateWorldMatrix(true, false); // ensure the ray uses this frame's pose
    this.raycaster.setFromCamera(SCREEN_CENTER, camera);
    this.raycaster.far = this.maxInteractDistance;

    const roots: THREE.Object3D[] = [];
    for (const entity of this.interactables.keys()) {
      roots.push(entity.three);
    }
    const hits = this.raycaster.intersectObjects(roots, true);

    // Walk up from the hit mesh to the entity root tagged in add().
    let nearest: PhysicEntity | KinematicEntity | null = null;
    for (const hit of hits) {
      let obj: THREE.Object3D | null = hit.object;
      while (obj) {
        const entity = obj.userData?.interactable as PhysicEntity | KinematicEntity | undefined;
        if (entity && this.interactables.has(entity)) {
          nearest = entity;
          break;
        }
        obj = obj.parent;
      }
      if (nearest) break;
    }

    if (nearest !== this.focused) {
      if (this.focused) {
        this.focused.dispatchEvent({ type: 'blur' } as never);
      }
      this.focused = nearest;
      if (nearest) {
        nearest.dispatchEvent({ type: 'focus' } as never);
      }
      this.setCrosshairActive(!!nearest);
    }
  }

  /* Start an interaction with the focused entity: disable player input and
     dispatch 'interact' with a `done` callback the handler calls when finished
     (which re-enables input). Safe to call from tests. */
  triggerInteract() {
    if (this.interacting || !this.focused || !this.player) {
      return;
    }
    this.interacting = true;
    if (this.crosshair) this.crosshair.style.display = 'none';
    this.player.inputController.setEnabled(false);
    const done = () => {
      this.interacting = false;
      if (this.crosshair) this.crosshair.style.display = '';
      this.player?.inputController.setEnabled(true);
    };
    this.focused.dispatchEvent({ type: 'interact', player: this.player, done } as never);
  }

  /* Update the physics world and the meshes. Must be called every frame. */
  update(terrain: ITerrain, delta: number = 0) {
    // Iterate through all entities and update them
    for (let entityId in this.entities) {
      const entity = this.entities[entityId];

      if (entity.update === undefined) {
        continue;
      }

      const position = entity.update(delta);
      if (position === null) {
        continue;
      }

      const { x, z } = this.entitiesPositions[entityId] || { x: null, z: null };
      const newX = Math.floor(position.x);
      const newZ = Math.floor(position.z);
      const hasMoved = x !== newX || z !== newZ;

      // Update terrain around dynamic entities
      if (hasMoved) {
        terrain.update(this.physics, entityId, newX, newZ);
      }

      this.entitiesPositions[entity.id] = { x: newX, z: newZ };
    };
  }

  // Store registered collision callbacks
  private collisionCallbacks: Map<string, (entity1: PhysicEntity | KinematicEntity | Player, entity2: PhysicEntity | KinematicEntity | Player) => void> = new Map();

  // Method to register a collision callback
  registerCollisionCallback(entity1: PhysicEntity | KinematicEntity | Player, entity2: PhysicEntity | KinematicEntity | Player, callback: (entity1: PhysicEntity | KinematicEntity | Player, entity2: PhysicEntity | KinematicEntity | Player) => void): void {
    const key = this.generateKey(entity1, entity2);
    this.collisionCallbacks.set(key, callback);
  }

  // Manage collisions (called every frame)
  manageCollisions() {
    const dispatcher = this.physics.getDispatcher();
    const numManifolds = dispatcher.getNumManifolds();

    // Standard rigid body collisions
    for (let i = 0; i < numManifolds; i++) {
      const contactManifold = dispatcher.getManifoldByIndexInternal(i);
      const body1: Ammo.btCollisionObject = contactManifold.getBody0();
      const body2: Ammo.btCollisionObject = contactManifold.getBody1();

      // Mapping entities from btCollisionObject was challenging. Initially, we iterated over
      // all entities to match collision shapes (entity.body.getCollisionShape() === body1.getCollisionShape()),
      // which was inefficient. Attempts to use setUserPointer() for ID mapping were unreliable.
      // Ultimately, we implemented setEntityId/getEntityId for robust entity identification.

      // @ts-ignore
      const id1 = body1.getCollisionShape().getEntityId()
      const entity1 = this.entities[id1] as PhysicEntity | KinematicEntity

      // @ts-ignore
      const id2 = body2.getCollisionShape().getEntityId()
      const entity2 = this.entities[id2] as PhysicEntity | KinematicEntity;

      if (entity1 && entity2) {
        const key = this.generateKey(entity1, entity2);
        if (this.collisionCallbacks.has(key)) {
          const callback = this.collisionCallbacks.get(key);
          if (callback) {
            const numContacts = contactManifold.getNumContacts();
            // If there are no contacts, this may be a ghost object overlap. Ghost objects (like
            // Player or KinematicEntity with only a ghost) do not generate contact points in the
            // manifold.
            if (numContacts === 0) {
              callback(entity1, entity2);
              break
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
  private generateKey(entity1: PhysicEntity | KinematicEntity | Player, entity2: PhysicEntity | KinematicEntity | Player): string {
    const idA = entity1.id;
    const idB = entity2.id;
    return idA < idB ? `${idA}-${idB}` : `${idB}-${idA}`;
  }
}
