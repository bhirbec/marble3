import * as THREE from 'three';
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import Stats from 'three/examples/jsm/libs/stats.module.js';

import { Player } from './player';
import Ammo from 'ammo'

import { PhysicEntity, GraphicEntity } from './entity';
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
  entities: { [key: string]: PhysicEntity | GraphicEntity } = {};
  entitiesPositions: { [key: string]: { x: number, z: number} } = {};

  constructor(physics: Ammo.btDiscreteDynamicsWorld) {
    super();
    this.physics = physics;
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

  // handleCollision(entity1: Entity, entity2: Entity, callback: () => void) {
  //   const body1 = entity1.body;
  //   const body2 = entity2.body;

  //   body1.addEventListener('collide', (event: { contact: CANNON.ContactEquation }) => {
  //     const collidedBody = event.contact.bi === body1 ? event.contact.bj : event.contact.bi;
  //     if (collidedBody.id === body2.id) {
  //       callback();
  //     }
  //   });
  // };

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

      if (entity.update !== undefined) {
        entity.update(delta);
      }

      // Update terrain around dynamic entities
      if (entity instanceof PhysicEntity && entity.mass > 0) {
        const { x, z } = this.entitiesPositions[entityId] || { x: null, z: null };
        const newX = Math.floor(entity.position.x);
        const newZ = Math.floor(entity.position.z);

        // Generate the terrain arround the new position
        if (x !== newX || z !== newZ) {
          terrain.update(this.physics, entityId, newX, newZ);
          this.entitiesPositions[entity.id] = { x: newX, z: newZ };
        }
      }
    };
  }
};
