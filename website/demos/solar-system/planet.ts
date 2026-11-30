import * as THREE from 'three';
import * as bullet from 'wasmotion/bullet';

import { PhysicEntity } from 'wasmotion/entity';
import type { Interactable } from 'wasmotion/cursor';
import type { Player } from 'wasmotion/player';
import type { FPS } from 'wasmotion';
import { BillboardLabel, outlinedTextTexture } from 'wasmotion/billboard';

import type { Body } from './bodies';

/* A planet (or the Sun) you can walk up to and click, ported from Maomi's space/planet.ts. A static
   (mass 0) body with a sphere collision shape sized to the planet, so it is solid and the look-at
   cursor can pick it; it spins, orbits, glows faintly when aimed at, and its name floats above it. */

// Angular speed = ORBIT_K / distance^1.5 (Kepler-ish): low enough that every planet stays walkable.
const ORBIT_K = 2.0;

export class Planet extends PhysicEntity implements Interactable {
  interactRange = 200; // an exhibit in open space: clickable from across the system
  readonly data: Body;

  private mat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
  private tex: THREE.Texture;
  private ring?: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private label: BillboardLabel;
  private hovered = false;
  private hi = 0; // eased hover highlight, 0 → 1

  private angle: number;
  private orbitSpeed: number;
  private posScratch = new bullet.btVector3(0, 0, 0); // reused, so orbiting allocates no WASM vectors
  private orbitCenter: () => THREE.Vector3;
  private origin = new THREE.Vector3();

  constructor(
    body: Body,
    private camera: THREE.Camera,
    private onSelect: (b: Body) => void,
    startAngle = 0,
    orbitCenter?: () => THREE.Vector3,
  ) {
    const geo = new THREE.SphereGeometry(body.radius, 48, 32);
    const tex = loadTexture(body.texture);
    const mat = body.star
      ? new THREE.MeshBasicMaterial({ map: tex }) // the Sun is unlit: always fully bright
      : new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 });
    super({ shape: new bullet.btSphereShape(body.radius), mass: 0, geometry: geo, material: mat });
    this.data = body;
    this.tex = tex;
    this.mat = mat;
    this.orbitSpeed = body.distance > 0 ? ORBIT_K / Math.pow(body.distance, 1.5) : 0;
    this.orbitCenter = orbitCenter ?? (() => this.origin);
    this.angle = startAngle;
    const c = this.orbitCenter();
    this.position = new THREE.Vector3(c.x + Math.cos(startAngle) * body.distance, 0, c.z + Math.sin(startAngle) * body.distance);

    if (body.ring) this.addRing(body.ring);
    this.label = new BillboardLabel(
      outlinedTextTexture(body.name, { font: '700 60px system-ui, sans-serif', outline: 'rgba(0,0,0,0.6)' }),
      [2.6, 0.65],
    );
    this.label.mesh.position.set(0, body.radius + 1.1, 0);
    this.three.add(this.label.mesh);
  }

  onCursorEnter() { this.hovered = true; }
  onCursorLeave() { this.hovered = false; }
  onCursorSelect(_player: Player) { this.onSelect(this.data); }

  update(delta = 0, engine?: FPS): void {
    super.update(delta, engine);
    // Moving a static body keeps it ray-pickable as long as its broadphase box follows it.
    if (this.orbitSpeed > 0) {
      this.angle += this.orbitSpeed * Math.min(delta, 0.1);
      const c = this.orbitCenter();
      this.moveTo(c.x + Math.cos(this.angle) * this.data.distance, 0, c.z + Math.sin(this.angle) * this.data.distance);
      engine?.world.updateSingleAabb(this.body);
    }
    if (this.mesh) this.mesh.rotation.y += Math.min(delta, 0.1) * this.data.spin;

    this.hi += ((this.hovered ? 1 : 0) - this.hi) * 0.2;
    if (this.mesh) this.mesh.scale.setScalar(1 + 0.06 * this.hi);
    if (this.mat instanceof THREE.MeshStandardMaterial) {
      this.mat.emissive.set(this.data.color);
      this.mat.emissiveIntensity = 0.35 * this.hi;
    }
    this.label.faceCamera(this.camera);
  }

  private moveTo(x: number, y: number, z: number) {
    this.posScratch.setValue(x, y, z);
    const t = this.body.getWorldTransform();
    t.setOrigin(this.posScratch);
    this.body.setWorldTransform(t);
    this.body.getMotionState().setWorldTransform(t);
    this.three.position.set(x, y, z);
  }

  private addRing(ring: NonNullable<Body['ring']>) {
    const geo = new THREE.RingGeometry(ring.inner, ring.outer, 96);
    // The ring texture is a radial strip: run it from the inner edge to the outer one.
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      uv.setXY(i, (v.length() - ring.inner) / (ring.outer - ring.inner), 0.5);
    }
    const mat = new THREE.MeshBasicMaterial({ map: loadTexture(ring.texture), transparent: true, side: THREE.DoubleSide, depthWrite: false });
    this.ring = new THREE.Mesh(geo, mat);
    this.ring.rotation.x = -Math.PI / 2 + ring.tilt;
    this.three.add(this.ring);
  }

  dispose(): void {
    if (this.disposed) return;
    bullet.destroy(this.posScratch);
    this.tex.dispose();
    this.mat.dispose();
    this.ring?.material.map?.dispose();
    this.ring?.material.dispose();
    this.ring?.geometry.dispose();
    this.label.dispose();
    super.dispose();
  }
}

function loadTexture(url: string): THREE.Texture {
  const tex = new THREE.TextureLoader().load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
