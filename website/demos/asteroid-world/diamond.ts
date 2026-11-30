import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { Collectible } from 'wasmotion/collectible';

/* A cut gem lying in the rubble: Maomi's Gems 2048 brilliant (crown, girdle and pavilion of
   twelve facets, clearcoated) as one body, so Bullet drops it and lets it tumble onto the rock.
   Mostly ice-white diamonds, now and then a coloured stone from the Gems 2048 palette. */

const SCALE = 1.7;
const FACETS = 12;
// Diamond white first and weighted up; the rest are Gems 2048's colours.
const COLORS = [0xd8f6ff, 0xd8f6ff, 0xd8f6ff, 0x1fd1b2, 0xef5a4c, 0xc056e8, 0x4f83f1, 0xe8b32c];

const cut = () => {
  const part = (top: number, bottom: number, height: number, y: number) =>
    new THREE.CylinderGeometry(top * SCALE, bottom * SCALE, height * SCALE, FACETS).translate(0, (y - 0.3) * SCALE, 0);
  const crown = part(0.26, 0.52, 0.34, 0.56);
  const girdle = part(0.56, 0.56, 0.12, 0.35);
  const pavilion = part(0.5, 0.08, 0.52, 0.04); // Gems 2048 stands its gems up; a loose stone points down
  const gem = mergeGeometries([crown, girdle, pavilion]);
  for (const g of [crown, girdle, pavilion]) g.dispose();
  return gem;
};

export class Diamond extends Collectible {
  private sparkle: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  private clock = Math.random() * 10;
  private turn = new THREE.Quaternion();

  constructor() {
    const color = new THREE.Color(COLORS[Math.floor(Math.random() * COLORS.length)]);
    super({
      item: 'diamond',
      pickup: 'both',
      radius: 0.6 * SCALE,
      geometry: cut(),
      material: new THREE.MeshPhysicalMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.25,
        roughness: 0.1,
        metalness: 0.15,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        flatShading: true,
      }),
    });
    // The glint over the stone, as in Gems 2048: it turns and pulses so a gem catches the eye far off.
    this.sparkle = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22 * SCALE, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }),
    );
    this.three.add(this.sparkle);
  }

  update(delta = 0, engine?: Parameters<Collectible['update']>[1]): void {
    super.update(delta, engine);
    this.clock += Math.min(delta, 0.1);
    // The glint stays upright above the stone whichever way the stone came to rest.
    this.sparkle.position.set(0, 1.1 * SCALE, 0).applyQuaternion(this.turn.copy(this.three.quaternion).invert());
    this.sparkle.rotation.y = this.clock * 1.5;
    this.sparkle.material.opacity = 0.3 + 0.3 * Math.sin(this.clock * 4);
  }

  dispose(): void {
    if (this.disposed) return;
    this.sparkle.geometry.dispose();
    this.sparkle.material.dispose();
    super.dispose();
  }
}
