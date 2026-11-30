import * as THREE from 'three';

import { BillboardLabel, outlinedTextTexture } from 'wasmotion/billboard';

import { BODIES, type Body } from './bodies';

/* The orrery itself, plain Three.js so any world can hold it: textured spheres that spin and orbit
   the Sun (a moon circles its planet), Saturn's ring, a glow around the Sun and the orbit paths.
   The homepage backdrop reuses it without labels. */

// Angular speed = ORBIT_K / distance^1.5, Kepler-ish: the inner planets sweep visibly faster.
const ORBIT_K = 2;

export type SolarSystemOptions = {
  /** A camera to turn the planets' name labels towards; no labels without one. */
  labelsFor?: THREE.Camera;
  orbitColor?: THREE.ColorRepresentation;
};

export type Planet = { body: Body; pivot: THREE.Object3D; mesh: THREE.Mesh };

export class SolarSystem {
  readonly group = new THREE.Group();
  readonly planets: Planet[] = [];
  readonly orbits: THREE.LineLoop[] = [];
  private labels: BillboardLabel[] = [];
  private angles = new Map<Planet, number>();
  private disposables: { dispose(): void }[] = [];

  constructor(private options: SolarSystemOptions = {}) {
    const loader = new THREE.TextureLoader();
    const texture = (url: string) => {
      const t = loader.load(url);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      this.disposables.push(t);
      return t;
    };
    const orbitMaterial = new THREE.LineBasicMaterial({ color: options.orbitColor ?? 0xffd24a, transparent: true, opacity: 0.35 });
    this.disposables.push(orbitMaterial);

    BODIES.forEach((body, i) => {
      const geometry = new THREE.SphereGeometry(body.radius, 48, 32);
      const map = texture(body.texture);
      const material = body.star ? new THREE.MeshBasicMaterial({ map }) : new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0 });
      const mesh = new THREE.Mesh(geometry, material);
      this.disposables.push(geometry, material);
      const pivot = new THREE.Object3D();
      pivot.add(mesh);
      if (body.ring) pivot.add(this.ring(body.ring, texture(body.ring.texture)));
      if (body.star) pivot.add(this.glow(body.radius));
      if (options.labelsFor) this.label(body, pivot);

      const planet = { body, pivot, mesh };
      this.planets.push(planet);
      this.angles.set(planet, i * 0.7);
      this.group.add(pivot);
      if (body.distance > 0 && !body.orbits) {
        const ring = orbitPath(body.distance, orbitMaterial);
        this.orbits.push(ring);
        this.disposables.push(ring.geometry);
        this.group.add(ring);
      }
    });
    this.update(0);
  }

  update(delta: number) {
    for (const planet of this.planets) {
      const { body, pivot, mesh } = planet;
      const angle = this.angles.get(planet)! + (body.distance > 0 ? ORBIT_K / Math.pow(body.distance, 1.5) : 0) * delta;
      this.angles.set(planet, angle);
      const centre = body.orbits ? this.planets.find((p) => p.body.name === body.orbits)!.pivot.position : ORIGIN;
      pivot.position.set(centre.x + Math.cos(angle) * body.distance, 0, centre.z + Math.sin(angle) * body.distance);
      mesh.rotation.y += body.spin * delta;
    }
    if (this.options.labelsFor) for (const label of this.labels) label.faceCamera(this.options.labelsFor);
  }

  /** The planet a ray hits first, if any. */
  pick(ray: THREE.Raycaster): Planet | undefined {
    const [hit] = ray.intersectObjects(this.planets.map((p) => p.mesh), false);
    return hit && this.planets.find((p) => p.mesh === hit.object);
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
    for (const l of this.labels) l.dispose();
    this.group.removeFromParent();
  }

  private ring(ring: NonNullable<Body['ring']>, map: THREE.Texture) {
    const geometry = new THREE.RingGeometry(ring.inner, ring.outer, 96);
    // The texture is a radial strip: map u from the inner edge to the outer one.
    const pos = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      uv.setXY(i, (v.length() - ring.inner) / (ring.outer - ring.inner), 0.5);
    }
    const material = new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    this.disposables.push(geometry, material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2 + ring.tilt;
    return mesh;
  }

  private glow(radius: number) {
    const canvas = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
    const c = canvas.getContext('2d')!;
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,214,110,0.9)');
    g.addColorStop(0.35, 'rgba(255,170,60,0.35)');
    g.addColorStop(1, 'rgba(255,140,40,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    const map = new THREE.CanvasTexture(canvas);
    const material = new THREE.SpriteMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.disposables.push(map, material);
    const sprite = new THREE.Sprite(material);
    sprite.scale.setScalar(radius * 4.2);
    return sprite;
  }

  private label(body: Body, pivot: THREE.Object3D) {
    const scale = Math.max(1, body.radius / 2.5);
    const label = new BillboardLabel(outlinedTextTexture(body.name), [2.6 * scale, 0.65 * scale]);
    label.mesh.position.y = body.radius + 1.1 * scale;
    pivot.add(label.mesh);
    this.labels.push(label);
  }
}

const ORIGIN = new THREE.Vector3();

const orbitPath = (radius: number, material: THREE.LineBasicMaterial) => {
  const points = Array.from({ length: 160 }, (_, i) => {
    const a = (i / 160) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
  });
  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), material);
};

/** A sphere of faint stars, as points that keep their pixel size at any distance. */
export const starfield = (count = 2500, radius = 1500, color: THREE.ColorRepresentation = 0xffffff) => {
  const points = Array.from({ length: count }, () => new THREE.Vector3().randomDirection().multiplyScalar(radius * (0.8 + Math.random() * 0.2)));
  return new THREE.Points(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.PointsMaterial({ color, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.9 }),
  );
};
