import * as THREE from 'three';
// @ts-ignore
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import Stats from 'three/examples/jsm/libs/stats.module.js';

import { Ammo } from './ammo';
import { Player } from './player';

import { PhysicEntity, GraphicEntity, KinematicEntity } from './entity';
import { ITerrain } from './terrain';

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
  entities: { [id: string]: PhysicEntity | GraphicEntity } = {};
  entitiesPositions: { [key: string]: { x: number, z: number} } = {};

  constructor(physics: Ammo.btDiscreteDynamicsWorld) {
    super();
    this.physics = physics;

    // this.physics.setContactProcessedCallback(15);
  }

  /* Add an entity to the world. */
  add(entity: PhysicEntity | GraphicEntity) {
    this.scene.add(entity.three);
    this.entities[entity.id] = entity;
  }

  /* Remove an entity from the world. */
  remove(entity: PhysicEntity | GraphicEntity) {
    this.scene.remove(entity.three);

    if (entity instanceof PhysicEntity) {
      this.physics.removeRigidBody(entity.body);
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
    const x = player.position.x;
    const z = player.position.z;
    const y = 10;

    // Position the camera
    this.camera.position.set(x - 25, y, z)

    // Position orbit controls
    this.orbit.target.set(x, 0, z);
    this.orbit.update();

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
      }

      this.stats.update();
      const cam = player.inputController.isLocked() ? player.camera : this.camera;
      this.renderer.render(this.scene, cam);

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

    return this.createContainer();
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
      const body0: Ammo.btCollisionObject = contactManifold.getBody0();
      const body1: Ammo.btCollisionObject = contactManifold.getBody1();

      const entity1 = this.getEntityByBody(body0);
      const entity2 = this.getEntityByBody(body1);

      if (entity1 && entity2) {
        const key = this.generateKey(entity1, entity2,);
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

  // Helper method to get PhysicEntity by its Ammo body
  private getEntityByBody(collisionObject: Ammo.btCollisionObject): PhysicEntity | KinematicEntity | Player | undefined {
    for (const id in this.entities) {
      const entity = this.entities[id];
      // Check if the entity is a PhysicEntity and if its body matches
      if (entity instanceof PhysicEntity) {
        const body: Ammo.btRigidBody = entity.body;
        if (body.getCollisionShape() === collisionObject.getCollisionShape()) {
          return entity;
        }
      }
      // Check for KinematicEntity or Player (Player extends KinematicEntity)
      if (entity instanceof KinematicEntity || entity instanceof Player) {
        const ghost: Ammo.btPairCachingGhostObject = entity.ghost;
        if (ghost.getCollisionShape() === collisionObject.getCollisionShape()) {
          return entity;
        }
      }
    }
    return undefined;
  }
}
