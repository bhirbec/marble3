import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import type { FPS } from 'wasmotion';
import { StaticMesh } from 'wasmotion/entity/static-mesh';
import type { Interactable } from 'wasmotion/cursor';
import type { Player } from 'wasmotion/player';
import { BillboardLabel, outlinedTextTexture } from 'wasmotion/billboard';

import type { Spacecraft } from './bodies';

/* A clickable spacecraft model, ported from Maomi's space/prop.ts and 3d-model-store.ts: the full
   model renders while its simplified proxy is the collision shape, a name floats above it, it
   glows when aimed at, and it may circle a moving body. The models are in ./assets/models. */

const models = import.meta.glob<string>('./assets/models/*.glb', { eager: true, query: '?url', import: 'default' });
const loader = new GLTFLoader();

export class SpacecraftProp extends StaticMesh implements Interactable {
  interactRange: number;
  orbitCenter?: () => THREE.Vector3;
  private angle = 0;
  private label: BillboardLabel;
  private glowMats: THREE.MeshStandardMaterial[] = [];
  private hovered = false;
  private hi = 0;

  constructor(
    collision: THREE.Object3D,
    visual: THREE.Object3D,
    readonly info: Spacecraft,
    private camera: THREE.Camera,
    private onSelect: (s: Spacecraft) => void,
  ) {
    super(collision, visual);
    this.interactRange = info.interactRange;
    visual.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      for (const mat of Array.isArray(m) ? m : [m]) if (mat instanceof THREE.MeshStandardMaterial) this.glowMats.push(mat);
    });
    const box = new THREE.Box3().setFromObject(visual);
    this.label = new BillboardLabel(
      outlinedTextTexture(info.name, { font: '700 56px system-ui, sans-serif', outline: 'rgba(0,0,0,0.6)' }),
      [Math.max(2.6, info.name.length * 0.34), 0.62],
    );
    this.label.mesh.position.set(0, box.max.y - box.min.y + 0.9, 0);
    this.three.add(this.label.mesh);
  }

  onCursorEnter() { this.hovered = true; }
  onCursorLeave() { this.hovered = false; }
  onCursorSelect(_player: Player) { this.onSelect(this.info); }

  update(delta = 0, engine?: FPS): void {
    super.update(delta, engine);
    const orbit = this.info.orbit;
    if (orbit && this.orbitCenter) {
      this.angle += orbit.speed * Math.min(delta, 0.1);
      const c = this.orbitCenter();
      this.position = new THREE.Vector3(c.x + Math.cos(this.angle) * orbit.radius, c.y + orbit.y, c.z + Math.sin(this.angle) * orbit.radius);
      engine?.world.updateSingleAabb(this.body);
    }
    this.hi += ((this.hovered ? 1 : 0) - this.hi) * 0.2;
    for (const mat of this.glowMats) {
      mat.emissive.setHex(0x5ad1ff);
      mat.emissiveIntensity = 0.5 * this.hi;
    }
    this.label.faceCamera(this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.label.dispose();
    this.three.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        (mat as THREE.MeshStandardMaterial).map?.dispose();
        mat.dispose();
      }
    });
    super.dispose();
  }
}

/* Load a model and its proxy, scale both so the model's widest horizontal span is `info.wide`,
   centre them, and stand them on y = 0 (the same transform on both, or physics drifts from the
   picture). Imported PBR materials are tamed: metalness near 1 renders black under plain lights. */
export async function loadSpacecraft(info: Spacecraft, camera: THREE.Camera, onSelect: (s: Spacecraft) => void): Promise<SpacecraftProp> {
  const [model, proxy] = await Promise.all([
    loader.loadAsync(models[`./assets/models/${info.model}.glb`]),
    loader.loadAsync(models[`./assets/models/${info.model}-proxy.glb`]),
  ]);
  const visual = model.scene;
  const collision = proxy.scene;
  visual.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const std = mat as THREE.MeshStandardMaterial;
      if ('metalness' in std) {
        std.metalness = Math.min(std.metalness, 0.2);
        std.roughness = Math.max(std.roughness, 0.6);
      }
    }
  });
  const size = new THREE.Box3().setFromObject(visual).getSize(new THREE.Vector3());
  const scale = info.wide / Math.max(size.x, size.z);
  visual.scale.setScalar(scale);
  collision.scale.setScalar(scale);
  const b = new THREE.Box3().setFromObject(visual);
  const offset = new THREE.Vector3(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  visual.position.copy(offset);
  collision.position.copy(offset);
  return new SpacecraftProp(collision, visual, info, camera, onSelect);
}
