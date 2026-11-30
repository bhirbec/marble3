import * as THREE from 'three';

import { FPS } from 'wasmotion';
import { btVector3, destroy } from 'wasmotion/bullet';
import { GraphicEntity } from 'wasmotion/entity';
import { defaultLights } from 'wasmotion/lights';
import { Sphere } from 'wasmotion/object';
import { VoxelTerrain } from 'wasmotion/terrain/voxels';

import { playerAtCamera, type MountExample } from '../example';
import { nebulaSky } from './sky';

/* Maomi's Asteroid world: a cratered field of grey voxels under a slowly turning sky, with neon
   wireframe orbs hopping in its low gravity. Walk into an orb to collect it; every fifth one
   doubles your speed, as in the original. Its quiz needed Maomi's content API, so it is gone. */

const SIZE = 112;
const TOUR_RADIUS = 34;
const ORBS = 12;
const GRAVITY = -3;

// Six greys, each block picked at random: the original's rubble look.
const greys = [0x5c5c62, 0x68686e, 0x75757b, 0x828288, 0x8f8f95, 0x9c9ca2];
const rubbleMaterials = () => ({
  types: Object.fromEntries(greys.map((c, i) => [`grey-${i}`, new THREE.MeshLambertMaterial({ color: c })])),
  getTypeAt: () => `grey-${Math.floor(Math.random() * greys.length)}`,
});

const orb = () =>
  new Sphere({
    radius: 0.6 + Math.random() * 1.4,
    mass: 1,
    material: new THREE.MeshBasicMaterial({ color: `hsl(${Math.random() * 360}, 100%, 60%)`, wireframe: true }),
    castShadow: false,
    receiveShadow: false,
  });

/** Turns the sky, kicks a resting orb up now and then, and drops a new wave once all are taken. */
class Field extends GraphicEntity {
  orbs = new Set<Sphere>();
  taken = new Set<Sphere>();
  score = 0;
  onWave?: () => void;
  private clock = 0;
  private kick = new btVector3(0, 0, 0);
  private low = new btVector3(0, GRAVITY, 0);

  constructor(private fps: FPS, private terrain: VoxelTerrain, private sky: THREE.Object3D) {
    super();
  }

  wave() {
    for (let i = 0; i < ORBS; i++) {
      const o = orb();
      const x = 8 + Math.random() * (SIZE - 16);
      const z = 8 + Math.random() * (SIZE - 16);
      o.position = new THREE.Vector3(x, this.terrain.heightMap[Math.floor(x)][Math.floor(z)] + 6 + Math.random() * 10, z);
      this.fps.add(o);
      o.body.setGravity(this.low); // after add(): adding a body gives it the world's gravity
      this.orbs.add(o);
    }
    this.onWave?.();
  }

  update(delta = 0) {
    this.sky.rotation.y += delta * 0.005;
    this.sky.rotation.x += delta * 0.005;
    for (const o of this.taken) {
      this.fps.remove(o);
      this.orbs.delete(o);
    }
    this.taken.clear();
    if (this.orbs.size === 0) this.wave();

    this.clock += delta;
    if (this.clock < 0.7) return;
    this.clock = 0;
    const list = [...this.orbs];
    const o = list[Math.floor(Math.random() * list.length)];
    this.kick.setValue((Math.random() - 0.5) * 3, 5 + Math.random() * 4, (Math.random() - 0.5) * 3);
    o.body.activate();
    o.body.applyCentralImpulse(this.kick);
  }

  dispose() {
    if (this.disposed) return;
    destroy(this.kick);
    destroy(this.low);
    super.dispose();
  }
}

export const mount: MountExample = () => {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
  const fps = new FPS();
  fps.scene.add(defaultLights({ shadowExtent: 70, shadowCenter: new THREE.Vector3(SIZE / 2, 0, SIZE / 2) }));
  const sky = nebulaSky();
  fps.scene.add(sky);

  const rubble = rubbleMaterials();
  const terrain = new VoxelTerrain(SIZE, rubble, { seed: 7, scale: 38, magnitude: 14, offset: 6 });
  terrain.generate();
  fps.add(terrain);

  const field = new Field(fps, terrain, sky);
  fps.add(field);
  field.wave();

  const ground = (x: number, z: number) => terrain.heightMap[Math.floor(x)]?.[Math.floor(z)] ?? 0;
  // The tour flies at one height over the highest ground near its circle. Following the ground
  // under it made the camera jump a whole block at every terrace it crossed.
  const highestOnLap = (radius: number) => {
    let top = 0;
    for (let i = 0; i < 360; i++) {
      const a = (i / 360) * Math.PI * 2;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) top = Math.max(top, ground(SIZE / 2 + Math.cos(a) * radius + dx, SIZE / 2 + Math.sin(a) * radius + dz));
      }
    }
    return top;
  };
  const lapTop = highestOnLap(TOUR_RADIUS);
  const centre = ground(SIZE / 2, SIZE / 2) + 2;
  const element = fps.start({ camera });
  fps.hud.text('score', 'Orbs 0', 'top-left');

  return {
    game: fps,
    element,
    camera,
    tour(seconds) {
      const a = seconds * 0.05;
      camera.position.set(SIZE / 2 + Math.cos(a) * TOUR_RADIUS, lapTop + 5, SIZE / 2 + Math.sin(a) * TOUR_RADIUS);
      camera.lookAt(SIZE / 2, centre, SIZE / 2);
    },
    dispose() {
      // The terrain leaves its materials to their owner; the sky is not an entity.
      for (const m of Object.values(rubble.types)) m.dispose();
      sky.geometry.dispose();
      sky.material.map?.dispose();
      sky.material.dispose();
    },
    // Collisions are registered per pair: the orbs alive now, and every later wave's.
    play: playerAtCamera(fps, camera, {}, (player) => {
      const watch = (o: Sphere) =>
        fps.registerCollisionCallback(o, player, () => {
          if (field.taken.has(o) || !field.orbs.has(o)) return;
          field.taken.add(o);
          field.score++;
          fps.hud.text('score', `Orbs ${field.score}`, 'top-left');
          if (field.score % 5 === 0 && player.controller.walkSpeed < 40) {
            player.controller.walkSpeed *= 2;
            fps.hud.banner('Faster!');
            setTimeout(() => fps.hud.banner(''), 1500);
          }
        });
      field.orbs.forEach(watch);
      field.onWave = () => field.orbs.forEach(watch);
      return () => { field.onWave = undefined; };
    }),
  };
};
