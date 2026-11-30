import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import dracoWasm from 'three/examples/jsm/libs/draco/draco_decoder.wasm?url';
import dracoWrapper from 'three/examples/jsm/libs/draco/draco_wasm_wrapper.js?url';

// The guns' geometry is Draco-compressed (11 MB of glTF down to 2.2 MB); their credits are in credits.ts.
const guns = import.meta.glob<string>('./assets/guns/*.glb', { eager: true, query: '?url', import: 'default' });
const gunUrl = (name: string) => guns[`./assets/guns/${name}.glb`];

// DRACOLoader fetches its decoder by file name from a folder; send those names to the files Vite bundled.
const draco = new DRACOLoader(
  new THREE.LoadingManager().setURLModifier((url) =>
    url.endsWith('draco_decoder.wasm') ? dracoWasm : url.endsWith('draco_wasm_wrapper.js') ? dracoWrapper : url,
  ),
);
const gltfLoader = new GLTFLoader().setDRACOLoader(draco);

/* Everything one gun is: its model + first-person placement, its stats, and its firing look. */
export type GunDef = {
  name: string;
  // Model + the transforms that seat it as a first-person viewmodel (baked onto its meshes).
  filename: string;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  scale?: THREE.Vector3;
  position?: THREE.Vector3;
  // Stats + firing look.
  damage: number;
  cooldownMs: number; // min time between shots (fire rate)
  muzzle: number;     // muzzle-flash colour
  tracer: number;     // tracer + impact-spark colour
  flashIntensity: number;
};

const GUNS: GunDef[] = [
  {
    name: 'Cyber Pistol',
    filename: gunUrl('cyberpunk-gun'),
    rotateX: -Math.PI,
    rotateY: Math.PI / 2,
    scale: new THREE.Vector3(0.007, 0.007, 0.007),
    position: new THREE.Vector3(-0.1, -0.2, -0.6),
    damage: 1,
    cooldownMs: 130,
    muzzle: 0xffcc66,
    tracer: 0xfff2b0,
    flashIntensity: 2.2,
  },
  {
    name: 'Rocket',
    filename: gunUrl('rockets-gun'),
    rotateY: Math.PI,
    rotateX: Math.PI / 2,
    scale: new THREE.Vector3(0.002, 0.002, 0.002),
    position: new THREE.Vector3(0.2, -0.5, -0.8),
    damage: 3,
    cooldownMs: 620,
    muzzle: 0xff7733,
    tracer: 0xff5522,
    flashIntensity: 4.5,
  },
  {
    name: 'Sci-Fi Laser',
    filename: gunUrl('sci-fi-gun'),
    rotateY: -Math.PI / 2,
    rotateZ: -Math.PI / 20,
    scale: new THREE.Vector3(0.001, 0.001, 0.001),
    position: new THREE.Vector3(0.5, -0.5, -0.75),
    damage: 1,
    cooldownMs: 60,
    muzzle: 0x66e0ff,
    tracer: 0x33ccff,
    flashIntensity: 1.6,
  },
];

/* Load a gun's model into a single Group (transforms baked onto its meshes) so the viewmodel can parent
   / move / swap / dispose it as one unit. Reads only the model + placement fields of the GunDef. */
async function loadGunModel(gun: GunDef): Promise<THREE.Group> {
  const gltf = await gltfLoader.loadAsync(gun.filename);
  const group = new THREE.Group();
  const meshes: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  for (const mesh of meshes) {
    if (gun.rotateX) mesh.rotateX(gun.rotateX);
    if (gun.rotateY) mesh.rotateY(gun.rotateY);
    if (gun.rotateZ) mesh.rotateZ(gun.rotateZ);
    if (gun.scale) mesh.scale.copy(gun.scale);
    if (gun.position) mesh.position.copy(gun.position);
    group.add(mesh);
  }
  return group;
}

// --- Weapon (viewmodel) ---------------------------------------------------------------------------

const disposeGroup = (g: THREE.Object3D) =>
  g.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());

/* The player's weapon viewmodel: the current gun's model parented to the camera, its muzzle flash, F-to-
   cycle, and a dip-and-raise swap transition. Exposes the current GunDef (damage / colours / fire rate)
   to the combat controller. Async model loads are guarded by a token so fast switching can't leave a
   stale model. */
export class Weapon {
  private idx = 0;
  private group?: THREE.Group;
  private swapT = 0; // 1 at the start of a swap → 0 when settled
  private token = 0;
  // Muzzle flash light at the gun, off until fire() (colour/intensity set per gun). Short range so it
  // doesn't flood the scene on every shot.
  private flash: THREE.PointLight;
  private flashT = 0;

  constructor(private camera: THREE.Camera) {
    this.flash = new THREE.PointLight(0xffcc66, 0, 5);
    this.flash.position.set(0.3, -0.3, -0.8);
    this.camera.add(this.flash);
    this.load();
  }

  get def(): GunDef {
    return GUNS[this.idx];
  }

  // Flash the muzzle for the current gun (called by the combat controller on each shot).
  fire() {
    this.flash.color.setHex(this.def.muzzle);
    this.flash.intensity = this.def.flashIntensity;
    this.flashT = 0.05;
  }

  // Cycle to the next gun (F key) and kick off the dip-and-raise transition.
  next(): GunDef {
    this.idx = (this.idx + 1) % GUNS.length;
    this.swapT = 1;
    this.load();
    return this.def;
  }

  private async load() {
    const mine = ++this.token;
    const group = await loadGunModel(this.def);
    if (mine !== this.token) { disposeGroup(group); return; } // superseded by a faster switch
    if (this.group) { this.camera.remove(this.group); disposeGroup(this.group); }
    this.group = group;
    this.camera.add(group);
  }

  // Drive the swap bob (gun dips then rises) and fade the muzzle flash.
  update(delta: number) {
    if (this.swapT > 0) {
      this.swapT = Math.max(0, this.swapT - delta * 3); // ~0.33s
      if (this.group) this.group.position.y = -Math.sin((1 - this.swapT) * Math.PI) * 0.5;
    }
    if (this.flashT > 0) { this.flashT -= delta; if (this.flashT <= 0) this.flash.intensity = 0; }
  }

  dispose() {
    this.camera.remove(this.flash);
    if (this.group) { this.camera.remove(this.group); disposeGroup(this.group); }
  }
}
