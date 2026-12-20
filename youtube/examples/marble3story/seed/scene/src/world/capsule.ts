// The seed capsule: a palm-sized pod of white ceramic petals over a dark hull, smooth where the
// world is blocks. `set()` takes how far each of its mechanisms has run, 0 to 1; the episode
// decides when. Its markings are the brand's, printed on the hull like a probe's.
import * as THREE from 'three';

import { clamp, easeInOut, easeOutBack, smooth } from './math';
import { CYAN, PINK } from './voxels';

export const RADIUS = 0.42;
const PETALS = 6;
const LID = 0.17 * Math.PI; // the polar angle the panels stop at: the hatch covers the rest
const WHITE = new THREE.Color(0xffffff);

export type CapsuleState = {
  /** The status light's brightness. */
  status: number;
  /** The three legs fold out and the hull stands up on them. */
  legs: number;
  /** The seams between the petals open and light. */
  seams: number;
  /** The petals fold down, one after another. */
  petals: number;
  /** The hatch over the pole swings back. */
  hatch: number;
  /** The iris over the core opens. */
  iris: number;
  /** The cradle lifts the core out of the hull. */
  rise: number;
  /** How lit the deck is. */
  deck: number;
};

export const SHUT: CapsuleState = { status: 0, legs: 0, seams: 0, petals: 0, hatch: 0, iris: 0, rise: 0, deck: 0 };

const decal = () => {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d')!;
  // The pixel marble (website/public/logo.svg), then the address in the heaviest face the page has.
  const cells = ['00111100', '01221110', '12211113', '12111113', '11111133', '11111133', '01111330', '00133300'];
  const k = 22;
  cells.forEach((row, y) => [...row].forEach((v, x) => {
    if (v === '0') return;
    g.fillStyle = v === '2' ? '#ffffff' : v === '3' ? '#a3124f' : '#ff3d8b';
    g.fillRect(40 + x * k, 40 + y * k, k, k);
  }));
  // Each line is set to the width left of the marble, whatever face the machine has: at a fixed 104 px the
  // address ran 52 px past the canvas and the hull read MARBLE3.DE.
  const [left, width] = [250, c.width - 250 - 44];
  const line = (text: string, weight: number, face: string, size: number, y: number) => {
    g.letterSpacing = '0px';
    g.font = `${weight} ${size}px ${face}`;
    const natural = g.measureText(text).width;
    if (natural > width) g.font = `${weight} ${Math.floor((size * width) / natural)}px ${face}`;
    else g.letterSpacing = `${(width - natural) / (text.length - 1)}px`;
    g.fillText(text, left, y);
  };
  g.textBaseline = 'middle';
  g.fillStyle = '#14161c';
  line('MARBLE3.DEV', 900, '"Arial Black", "Helvetica Neue", Arial, sans-serif', 104, 100);
  g.fillStyle = '#3d424e';
  line('3D GAME ENGINE', 700, '"Helvetica Neue", Arial, sans-serif', 50, 196);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

/** The inside of a panel: dark, with a few lit traces. Machinery, not a petal. */
const traces = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#3de0ff';
  g.lineWidth = 3;
  g.strokeRect(18, 18, 220, 220);
  g.lineWidth = 2;
  for (const [x0, y0, x1, y1] of [[18, 90, 120, 90], [120, 90, 120, 200], [120, 200, 238, 200], [60, 18, 60, 60], [60, 60, 190, 60], [190, 60, 190, 150], [190, 150, 238, 150]]) {
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  }
  g.fillStyle = '#ff3d8b';
  for (const [x, y] of [[120, 90], [190, 60], [120, 200], [60, 60]]) g.fillRect(x - 6, y - 6, 12, 12);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

const deckArt = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 512);
  g.translate(256, 256);
  for (const [r, w, col] of [[236, 5, '#3de0ff'], [196, 2, '#ff3d8b'], [150, 8, '#ff3d8b'], [108, 2, '#3de0ff']] as const) {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.strokeStyle = '#3de0ff';
  g.lineWidth = 3;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const [r0, r1] = [i % 4 ? 214 : 204, 228];
    g.beginPath();
    g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

export class Capsule {
  readonly three = new THREE.Group();
  private petals: THREE.Group[] = [];
  private legs: THREE.Group[] = [];
  private blades: THREE.Group[] = [];
  private cradle = new THREE.Group();
  private hatch = new THREE.Group();
  private arms: THREE.Mesh[] = [];
  private studs: THREE.MeshStandardMaterial;
  private lining: THREE.MeshStandardMaterial;
  private deck: THREE.MeshStandardMaterial;
  private owned: { dispose(): void }[] = [];

  constructor() {
    const keep = <T extends { dispose(): void }>(x: T) => (this.owned.push(x), x);
    const ceramic = keep(new THREE.MeshPhysicalMaterial({ color: 0xb9bdc8, roughness: 0.34, metalness: 0.05, clearcoat: 0.6, clearcoatRoughness: 0.3 }));
    const metal = keep(new THREE.MeshStandardMaterial({ color: 0x1a1c23, roughness: 0.38, metalness: 0.85 }));
    this.lining = keep(new THREE.MeshStandardMaterial({ color: 0x15161c, roughness: 0.5, metalness: 0.6, emissive: 0xffffff, emissiveMap: traces(), emissiveIntensity: 0, side: THREE.BackSide }));
    this.studs = keep(new THREE.MeshStandardMaterial({ color: 0x220a14, emissive: PINK, emissiveIntensity: 0 }));
    this.deck = keep(new THREE.MeshStandardMaterial({ color: 0x0c0d11, roughness: 0.45, metalness: 0.7, emissiveMap: deckArt(), emissive: 0xffffff, emissiveIntensity: 0 }));
    const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true) => {
      const mesh = new THREE.Mesh(keep(geometry), material);
      mesh.castShadow = mesh.receiveShadow = shadow;
      parent.add(mesh);
      return mesh;
    };

    // The hull: a bowl from just under the equator, a band round it with twelve studs.
    add(this.three, new THREE.SphereGeometry(RADIUS, 64, 24, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), metal);
    add(this.three, new THREE.TorusGeometry(RADIUS * 1.005, 0.022, 12, 96), metal).rotation.x = Math.PI / 2;
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5) / 12) * Math.PI * 2;
      const stud = add(this.three, new THREE.BoxGeometry(0.028, 0.02, 0.012), this.studs, false);
      stud.position.set(Math.cos(a) * (RADIUS + 0.024), -0.004, Math.sin(a) * (RADIUS + 0.024));
      stud.rotation.y = -a + Math.PI / 2;
    }

    // Six petals, each hinged on the band at the middle of its arc.
    const gap = 0.012;
    const arc = (Math.PI * 2) / PETALS;
    for (let i = 0; i < PETALS; i++) {
      const mid = (i + 0.5) * arc;
      const hinge = new THREE.Group();
      hinge.position.set(Math.cos(mid) * RADIUS, 0.012, Math.sin(mid) * RADIUS);
      // SphereGeometry puts phi at the world angle pi - phi, so the arc is taken from its far end.
      const shell = new THREE.Group();
      shell.position.copy(hinge.position).negate();
      const [phi, theta] = [Math.PI - (i + 1) * arc + gap, [LID, 0.495 * Math.PI - LID]];
      add(shell, new THREE.SphereGeometry(RADIUS * 1.012, 24, 20, phi, arc - 2 * gap, theta[0], theta[1]), ceramic);
      add(shell, new THREE.SphereGeometry(RADIUS * 0.985, 24, 20, phi, arc - 2 * gap, theta[0], theta[1]), this.lining, false);
      // A raised rib down the middle of each petal: something for the light to catch.
      add(shell, new THREE.SphereGeometry(RADIUS * 1.022, 6, 16, Math.PI - mid - 0.03, 0.06, LID + 0.05, 0.12 * Math.PI), metal, false);
      if (i === 1) {
        const mark = new THREE.Mesh(
          keep(new THREE.SphereGeometry(RADIUS * 1.016, 24, 8, phi + 0.1, arc - 2 * gap - 0.2, 0.3 * Math.PI, 0.056 * Math.PI)),
          keep(new THREE.MeshStandardMaterial({ map: decal(), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 })),
        );
        shell.add(mark);
      }
      hinge.add(shell);
      hinge.userData.axis = new THREE.Vector3(-Math.sin(mid), 0, Math.cos(mid));
      hinge.userData.out = new THREE.Vector3(Math.cos(mid), 0, Math.sin(mid));
      hinge.userData.home = hinge.position.clone();
      this.three.add(hinge);
      this.petals.push(hinge);
    }

    // The hatch: a cap over the pole, hinged on its rim away from the marking.
    const rim = RADIUS * Math.sin(LID);
    this.hatch.position.set(-rim, RADIUS * Math.cos(LID), 0);
    const lid = add(this.hatch, new THREE.SphereGeometry(RADIUS * 1.014, 32, 8, 0, Math.PI * 2, 0, LID - 0.012), ceramic);
    lid.position.set(rim, -RADIUS * Math.cos(LID), 0);
    add(this.hatch, new THREE.CylinderGeometry(0.02, 0.02, 0.05, 12), metal).position.set(rim, RADIUS * (1.014 - Math.cos(LID)) + 0.02, 0);
    add(this.hatch, new THREE.SphereGeometry(0.016, 12, 8), this.studs, false).position.set(rim, RADIUS * (1.014 - Math.cos(LID)) + 0.052, 0);
    // Two arms from the band up to the hatch's hinge, so it is not held open by nothing.
    for (const z of [-0.07, 0.07]) {
      const arm = add(this.three, new THREE.BoxGeometry(0.014, 0.3, 0.014), metal, false);
      arm.position.set(-(rim + RADIUS) / 2 - 0.012, RADIUS * Math.cos(LID) / 2 + 0.01, z);
      arm.rotation.z = -Math.atan2(RADIUS - rim, RADIUS * Math.cos(LID));
      arm.visible = false;
      this.arms.push(arm);
    }
    this.three.add(this.hatch);

    // Three legs folded into the hull.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.3;
      const leg = new THREE.Group();
      leg.position.set(Math.cos(a) * RADIUS * 0.8, -RADIUS * 0.55, Math.sin(a) * RADIUS * 0.8);
      leg.rotation.y = -a;
      const strut = add(leg, new THREE.BoxGeometry(0.03, 0.3, 0.045), metal);
      strut.position.y = -0.13;
      add(leg, new THREE.CylinderGeometry(0.05, 0.06, 0.018, 16), metal).position.y = -0.285;
      this.three.add(leg);
      this.legs.push(leg);
    }

    // Inside: the deck, the iris over the well, and the cradle that lifts the core.
    const deck = add(this.three, new THREE.RingGeometry(0.2, RADIUS * 0.975, 64), this.deck);
    deck.rotation.x = -Math.PI / 2;
    deck.position.y = -0.02;
    const blade = new THREE.Shape();
    blade.moveTo(0, 0);
    blade.lineTo(0.2, -0.05);
    blade.lineTo(0.21, 0.13);
    blade.closePath();
    for (let i = 0; i < 6; i++) {
      const pivot = new THREE.Group();
      const a = (i / 6) * Math.PI * 2;
      pivot.position.set(Math.cos(a) * 0.2, -0.008, Math.sin(a) * 0.2);
      pivot.rotation.y = -a + Math.PI;
      const leaf = add(pivot, new THREE.ShapeGeometry(blade), metal, false);
      leaf.rotation.x = -Math.PI / 2;
      (leaf.material as THREE.Material).side = THREE.DoubleSide;
      this.three.add(pivot);
      this.blades.push(pivot);
    }
    add(this.cradle, new THREE.CylinderGeometry(0.035, 0.05, 0.3, 20), metal).position.y = -0.15;
    for (let i = 0; i < 3; i++) {
      const prong = add(this.cradle, new THREE.TorusGeometry(0.15, 0.012, 8, 20, Math.PI * 0.42), metal, false);
      prong.rotation.set(0, (i / 3) * Math.PI * 2, -Math.PI * 0.5 - 0.1, 'YXZ');
      prong.position.y = 0.16;
    }
    this.three.add(this.cradle);
    this.set(SHUT);
  }

  /** How far the hull's centre stands off the ground: on its belly, then on its legs. */
  static stand(legs: number): number {
    return RADIUS + 0.063 * smooth(legs);
  }

  /** Where the core rests in the cradle, in the capsule's own frame, for a given `rise`. */
  static cradleAt(rise: number): number {
    return -0.2 + 0.5 * easeInOut(rise);
  }

  set(s: CapsuleState) {
    this.studs.emissiveIntensity = 2.6 * s.status;
    this.lining.emissiveIntensity = 1.6 * s.seams;
    this.deck.emissiveIntensity = 2.6 * s.deck;
    this.petals.forEach((hinge, i) => {
      // One after another round the hull, each landing with a little overshoot.
      const u = clamp(s.petals * (1 + 0.14 * (PETALS - 1)) - 0.14 * i);
      const { axis, out, home } = hinge.userData as { axis: THREE.Vector3; out: THREE.Vector3; home: THREE.Vector3 };
      hinge.position.copy(home).addScaledVector(out, 0.022 * smooth(s.seams));
      hinge.quaternion.setFromAxisAngle(axis, -1.72 * easeOutBack(u, 1.1));
    });
    this.legs.forEach((leg) => {
      leg.rotation.z = -0.95 + 1.5 * easeOutBack(s.legs, 1.3);
    });
    this.blades.forEach((pivot, i) => (pivot.rotation.y = -(i / 6) * Math.PI * 2 + Math.PI - 1.15 * easeInOut(s.iris)));
    this.cradle.position.y = Capsule.cradleAt(s.rise) - 0.16;
    this.hatch.rotation.z = 1.7 * easeOutBack(s.hatch, 0.9);
    for (const arm of this.arms) arm.visible = s.petals > 0.3; // inside the shell until the panels are down
  }

  dispose() {
    for (const o of this.owned) o.dispose();
  }
}

/** The seed itself: a lit marble in three slow rings, and the light it throws on the ground. */
export class Core {
  readonly three = new THREE.Group();
  readonly light = new THREE.PointLight(PINK, 0, 34, 1.9);
  private shell: THREE.MeshStandardMaterial;
  private heart: THREE.MeshBasicMaterial;
  private rings: THREE.Mesh[] = [];
  private ringMaterial: THREE.MeshBasicMaterial;

  constructor() {
    this.shell = new THREE.MeshStandardMaterial({ color: 0x3a0a1c, roughness: 0.15, metalness: 0.2, emissive: PINK, emissiveIntensity: 0.4, transparent: true, opacity: 0.82 });
    this.heart = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.ringMaterial = new THREE.MeshBasicMaterial({ color: CYAN });
    this.three.add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 48, 32), this.shell));
    this.three.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 16), this.heart));
    for (const r of [0.15, 0.185, 0.22]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0045, 8, 96), this.ringMaterial);
      this.rings.push(ring);
      this.three.add(ring);
    }
    this.three.add(this.light);
  }

  /** `power` 0 is the dormant seed, 1 is awake; `size` scales it as it grows into the robot's heart. */
  set(t: number, power: number, size: number, rings: number) {
    this.three.scale.setScalar(size);
    this.shell.emissiveIntensity = 0.25 + 3.2 * power;
    this.heart.color.copy(PINK).lerp(WHITE, 0.55).multiplyScalar(0.3 + 4.2 * power);
    this.ringMaterial.color.copy(CYAN).multiplyScalar(0.05 + 2.2 * rings);
    this.light.intensity = 7 * power * size;
    this.rings.forEach((ring, i) => {
      ring.scale.setScalar(0.4 + 0.6 * smooth(rings));
      ring.rotation.set(t * (0.9 + 0.35 * i) + i * 1.3, t * (0.6 - 0.25 * i) + i * 2.1, t * 0.4 * (i - 1));
    });
  }
}
