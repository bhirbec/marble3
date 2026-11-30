import * as THREE from 'three';

import { Collectible } from 'wasmotion/collectible';

/* A cut gem lying in the rubble: a brilliant (table, crown, a knife-edge girdle, a deep pavilion to
   the point) whose rings of corners sit half a step apart, so every face is a triangular facet that
   catches the light on its own. One body, so Bullet drops it and lets it tumble onto the rock.
   Mostly ice-white diamonds, now and then a coloured stone. */

const SCALE = 1.7;
const SIDES = 4;
// Diamond white first and weighted up.
const COLORS = [0xd8f6ff, 0xd8f6ff, 0xd8f6ff, 0x1fd1b2, 0xef5a4c, 0xc056e8, 0x4f83f1, 0xe8b32c];

// Bottom to top, [radius, height, turn in steps]: the point, the pavilion's break, the girdle's two
// edges, the crown's break, the table's edge, the table's centre.
const RINGS = [[0, -0.6, 0], [0.2, -0.32, 0], [0.36, -0.03, 0.5], [0.36, 0, 0.5], [0.29, 0.09, 0], [0.19, 0.16, 0.5], [0, 0.16, 0]];

const cut = () => {
  const n = SIDES * 2;
  const corner = ([r, y, turn]: number[], i: number) => {
    const a = ((i + turn) / n) * Math.PI * 2;
    return [r * Math.cos(a) * SCALE, (y + 0.12) * SCALE, r * Math.sin(a) * SCALE];
  };
  const v: number[] = [];
  for (let k = 0; k < RINGS.length - 1; k++) {
    for (let i = 0; i < n; i++) {
      const [a0, a1, b0, b1] = [corner(RINGS[k], i), corner(RINGS[k], i + 1), corner(RINGS[k + 1], i), corner(RINGS[k + 1], i + 1)];
      if (RINGS[k][0] > 0) v.push(...a0, ...b0, ...a1);
      if (RINGS[k + 1][0] > 0) v.push(...a1, ...b0, ...b1);
    }
  }
  const gem = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  gem.computeVertexNormals();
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
      radius: 0.5 * SCALE,
      geometry: cut(),
      material: new THREE.MeshPhysicalMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.1,
        roughness: 0.18,
        metalness: 0.15,
        clearcoat: 1,
        clearcoatRoughness: 0,
        iridescence: 0.5,
        envMapIntensity: 1.6,
        flatShading: true,
        side: THREE.DoubleSide,
      }),
    });
    // The glint over the stone: it turns and pulses so a gem catches the eye far off.
    this.sparkle = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.08 * SCALE, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.three.add(this.sparkle);
  }

  update(delta = 0, engine?: Parameters<Collectible['update']>[1]): void {
    super.update(delta, engine);
    this.clock += Math.min(delta, 0.1);
    // The glint stays upright above the stone whichever way the stone came to rest.
    this.sparkle.position.set(0, 0.75 * SCALE, 0).applyQuaternion(this.turn.copy(this.three.quaternion).invert());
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
