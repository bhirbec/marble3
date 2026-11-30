import * as THREE from 'three';

const _p = new THREE.Vector3();
const DROP_SPEED = 16; // units/sec — the cage falls fast once released
const GROUND_Y = -2;   // the arena floor (terrain's ground box top)

// Shared dark-metal material for every cage's bars.
const BAR_MAT = new THREE.MeshStandardMaterial({ color: 0x30303a, metalness: 0.75, roughness: 0.35 });

/* A cage a flyer carries and drops on the player. While carried it's a child of the flyer (hanging
   below it); drop() reparents it to the world and it falls straight down, fast. When it lands, if the
   player is within its footprint they're trapped. It's more than wide enough to swallow the player. */
export class Cage {
  readonly group: THREE.Group;
  readonly radius: number;
  private height: number;
  private dropped = false;
  private landed = false;
  private disposed = false;

  constructor(radius = 1.5, height = 2.8) {
    this.radius = radius;
    this.height = height;
    this.group = this.build();
    this.group.position.y = -(height / 2 + 0.8); // hang below the flyer while carried
  }

  get isDropped() { return this.dropped; }

  private build(): THREE.Group {
    const g = new THREE.Group();
    const R = this.radius, H = this.height;
    // Vertical bars around the perimeter.
    const barGeo = new THREE.CylinderGeometry(0.05, 0.05, H, 6);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const bar = new THREE.Mesh(barGeo, BAR_MAT);
      bar.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
      g.add(bar);
    }
    // Top / middle / bottom rings.
    const ringGeo = new THREE.TorusGeometry(R, 0.06, 8, 28);
    for (const y of [H / 2, 0, -H / 2]) {
      const ring = new THREE.Mesh(ringGeo, BAR_MAT);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      g.add(ring);
    }
    // Two crossbars closing the top so it reads as a proper cage.
    const crossGeo = new THREE.CylinderGeometry(0.05, 0.05, R * 2, 6);
    const cx = new THREE.Mesh(crossGeo, BAR_MAT); cx.rotation.z = Math.PI / 2; cx.position.y = H / 2; g.add(cx);
    const cz = new THREE.Mesh(crossGeo, BAR_MAT); cz.rotation.x = Math.PI / 2; cz.position.y = H / 2; g.add(cz);
    return g;
  }

  // Detach from the flyer and start falling straight down from its current world position.
  drop(scene: THREE.Object3D) {
    if (this.dropped) return;
    this.dropped = true;
    this.group.getWorldPosition(_p);
    this.group.parent?.remove(this.group);
    scene.add(this.group);
    this.group.position.copy(_p);
  }

  // While falling, drop fast; when it lands, return true iff the player is inside its footprint.
  update(delta: number, playerPos: THREE.Vector3): boolean {
    if (!this.dropped || this.landed) return false;
    this.group.position.y -= DROP_SPEED * delta;
    const restY = GROUND_Y + this.height / 2;
    if (this.group.position.y <= restY) {
      this.group.position.y = restY;
      this.landed = true;
      const dx = playerPos.x - this.group.position.x;
      const dz = playerPos.z - this.group.position.z;
      return Math.hypot(dx, dz) <= this.radius;
    }
    return false;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.group.parent?.remove(this.group);
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
    // BAR_MAT is shared across cages, so it isn't disposed here.
  }
}
