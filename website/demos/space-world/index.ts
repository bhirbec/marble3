import * as THREE from 'three';

import { FPS } from 'wasmotion';
import { BillboardLabel, outlinedTextTexture } from 'wasmotion/billboard';
import { btStaticPlaneShape, btVector3, destroy } from 'wasmotion/bullet';
import { GraphicEntity, PhysicEntity } from 'wasmotion/entity';
import { Icosahedron } from 'wasmotion/object';

import { playerAtCamera, type MountExample } from '../example';

/* A walkable Solar System: the Sun and eight planets orbiting it on yellow rings, Earth's Moon
   circling Earth, a name over each, and a drift of weightless asteroids by the spawn for the player
   to shove. Not to scale: distances follow the square root of the real ones, so every planet is a
   walk away. Planets are visual-only entities; the asteroids and the player are Bullet bodies.
   Until someone plays, the camera drifts through the asteroids towards the Sun. */

type Body = { name: string; radius: number; distance: number; spin: number; color: string; gas?: boolean; ring?: [number, number]; orbits?: string };

const BODIES: Body[] = [
  { name: 'Sun', radius: 12, distance: 0, spin: 0.03, color: '#ffc93c' },
  { name: 'Mercury', radius: 0.55, distance: 17, spin: 0.05, color: '#b0a08c' },
  { name: 'Venus', radius: 1.3, distance: 23, spin: -0.02, color: '#d8b06a' },
  { name: 'Earth', radius: 1.4, distance: 27, spin: 0.08, color: '#3f7bd8' },
  { name: 'Moon', radius: 0.4, distance: 7, spin: 0.04, color: '#cfcfd6', orbits: 'Earth' },
  { name: 'Mars', radius: 0.75, distance: 33, spin: 0.08, color: '#c1552f' },
  { name: 'Jupiter', radius: 7, distance: 62, spin: 0.12, color: '#d8b48c', gas: true },
  { name: 'Saturn', radius: 6, distance: 84, spin: 0.11, color: '#e3d29a', gas: true, ring: [7.6, 13.2] },
  { name: 'Uranus', radius: 3.5, distance: 118, spin: 0.09, color: '#9fe0e0', gas: true },
  { name: 'Neptune', radius: 3.4, distance: 148, spin: 0.09, color: '#3b5be0', gas: true },
];

// Angular speed = ORBIT_K / distance^1.5, Kepler-ish, and slow enough that the player can catch any planet.
const ORBIT_K = 2;

/** A surface painted on a canvas: bands for the gas giants, blotches for the rocky worlds. */
const surface = ({ color, gas }: Body): THREE.CanvasTexture => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 128 });
  const c = canvas.getContext('2d')!;
  const base = new THREE.Color(color);
  c.fillStyle = color;
  c.fillRect(0, 0, 256, 128);
  for (let i = 0; i < (gas ? 14 : 60); i++) {
    const shade = base.clone().offsetHSL(0, 0, (Math.random() - 0.5) * 0.2);
    c.fillStyle = `#${shade.getHexString()}`;
    if (gas) {
      c.fillRect(0, Math.random() * 128, 256, 3 + Math.random() * 10);
    } else {
      c.beginPath();
      c.arc(Math.random() * 256, Math.random() * 128, 2 + Math.random() * 10, 0, Math.PI * 2);
      c.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

/** A planet (or the Sun, or a moon): a textured sphere that spins and orbits, with a name that faces the camera. */
class Planet extends GraphicEntity {
  private mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial | THREE.MeshStandardMaterial>;
  private label: BillboardLabel;
  private angle: number;
  private speed: number;

  constructor(
    private body: Body,
    private camera: THREE.Camera,
    private center: () => THREE.Vector3,
    startAngle: number,
  ) {
    super();
    const map = surface(body);
    const material = body.distance === 0 ? new THREE.MeshBasicMaterial({ map }) : new THREE.MeshStandardMaterial({ map, roughness: 1 });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(body.radius, 48, 32), material);
    this.three.add(this.mesh);
    if (body.ring) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(body.ring[0], body.ring[1], 96),
        new THREE.MeshBasicMaterial({ color: '#cbb98a', transparent: true, opacity: 0.6, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2 + 0.45;
      this.three.add(ring);
    }
    const scale = Math.max(1, body.radius / 2.5);
    this.label = new BillboardLabel(outlinedTextTexture(body.name), [2.6 * scale, 0.65 * scale]);
    this.label.mesh.position.y = body.radius + 1.1 * scale;
    this.three.add(this.label.mesh);
    this.angle = startAngle;
    this.speed = body.distance > 0 ? ORBIT_K / Math.pow(body.distance, 1.5) : 0;
    this.update();
  }

  get position() {
    return this.three.position;
  }

  update(delta = 0) {
    this.angle += this.speed * delta;
    const c = this.center();
    this.three.position.set(c.x + Math.cos(this.angle) * this.body.distance, 0, c.z + Math.sin(this.angle) * this.body.distance);
    this.mesh.rotation.y += this.body.spin * delta;
    this.label.faceCamera(this.camera);
  }

  dispose() {
    if (this.disposed) return;
    this.label.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
    super.dispose();
  }
}

const orbitRing = (radius: number) =>
  new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 160 }, (_, i) => new THREE.Vector3(Math.cos((i / 160) * Math.PI * 2) * radius, 0, Math.sin((i / 160) * Math.PI * 2) * radius)),
    ),
    new THREE.LineBasicMaterial({ color: 0xffff00, transparent: true, opacity: 0.4 }),
  );

const starfield = () => {
  const points = Array.from({ length: 2500 }, () => new THREE.Vector3().randomDirection().multiplyScalar(1500));
  return new THREE.Points(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false }),
  );
};

export const mount: MountExample = () => {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
  const fps = new FPS();
  fps.scene.background = new THREE.Color(0x02030a);
  fps.scene.add(starfield());
  fps.scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  fps.scene.add(new THREE.PointLight(0xfff2d0, 2.5, 0, 0)); // at the Sun, no falloff

  // An invisible floor through the Sun's middle: the player walks on it, the starfield shows through.
  fps.add(new PhysicEntity({ mass: 0, shape: new btStaticPlaneShape(new btVector3(0, 1, 0), 0) }));

  const planets = new Map<string, Planet>();
  const origin = new THREE.Vector3();
  BODIES.forEach((body, i) => {
    const parent = body.orbits ? planets.get(body.orbits) : undefined;
    if (body.distance > 0 && !parent) fps.scene.add(orbitRing(body.distance));
    const planet = new Planet(body, camera, () => parent?.position ?? origin, i * 0.7);
    planets.set(body.name, planet);
    fps.add(planet);
  });

  // Weightless asteroids between the spawn and the Sun: walk into them and they tumble away.
  const still = new btVector3(0, 0, 0);
  const spin = new btVector3(0, 0, 0);
  const rock = new THREE.MeshStandardMaterial({ color: 0x8a8478, roughness: 1, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const asteroid = new Icosahedron({ radius: 0.35 + Math.random() * 0.5, detail: 1, mass: 2, material: rock });
    const side = i % 2 ? 1 : -1;
    asteroid.position = new THREE.Vector3(side * (1 + Math.random() * 7), 0.8 + Math.random() * 2.5, 18 + Math.random() * 7);
    fps.add(asteroid);
    asteroid.body.setGravity(still); // after add(): adding a body gives it the world's gravity
    spin.setValue(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5);
    asteroid.body.setAngularVelocity(spin);
  }
  destroy(still);
  destroy(spin);

  const element = fps.start({ camera });
  fps.hud.hint('Walk to the planets · shove the asteroids');
  return {
    game: fps,
    element,
    camera,
    tour(seconds) {
      const s = seconds * 0.12;
      camera.position.set(Math.sin(s) * 9, 2.2 + Math.sin(s * 1.7) * 0.8, 31 + Math.cos(s * 0.8) * 3);
      camera.lookAt(Math.sin(s * 0.6) * 12, 1.5, 0);
    },
    play: playerAtCamera(fps, camera, { walkSpeed: 11 }),
  };
};
