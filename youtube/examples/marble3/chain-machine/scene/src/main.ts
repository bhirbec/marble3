// Ticket #1440 (redo), a Marble3 0.5.0 demo scene: a chain-reaction machine in a glass-fronted slot.
// A wrecking ball on a hinge smashes four balls off a shelf, through a peg field and a funnel onto a
// hinged spinner, down a chute into a support post; the post falls, a hinged trapdoor drops and a
// hopper of marbles floods out. Every motion is Bullet's (the engine's FPS world, hinge constraints
// included); nothing is keyframed. The capture (../capture.mjs) drives time and the camera.
import * as THREE from 'three';
import { FPS } from 'marble3';
import * as bullet from 'marble3/bullet';
import { Box, Sphere } from 'marble3/object';
import type { PhysicEntity } from 'marble3/entity';
import { defaultLights } from 'marble3/lights';

const DISABLE_DEACTIVATION = 4;
const SETTLE_STEPS = 120;

const fps = new FPS();
let loaded = false;
fps.resume = () => void (loaded = true);
fps.renderer.toneMapping = THREE.ACESFilmicToneMapping;
fps.renderer.toneMappingExposure = 1.1;

// Sky: warm sunset orange overhead down to a peach horizon the fog matches.
const HORIZON = 0xffe3c4;
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(150, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: new THREE.Color(0x3a1c71) }, mid: { value: new THREE.Color(0xd76d77) }, low: { value: new THREE.Color(HORIZON) } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 low; varying vec3 vDir; void main() { float h = max(vDir.y, 0.0); vec3 c = h < 0.25 ? mix(low, mid, smoothstep(0.0, 0.25, h)) : mix(mid, top, smoothstep(0.25, 0.8, h)); gl_FragColor = vec4(c, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  }),
);
skyDome.renderOrder = -1;
fps.scene.add(skyDome);
fps.scene.fog = new THREE.Fog(HORIZON, 24, 70);

const tune = (e: PhysicEntity, friction: number, restitution: number) => {
  e.body.setFriction(friction);
  e.body.setRestitution(restitution);
  e.body.setActivationState(DISABLE_DEACTIVATION);
  return e;
};
const add = <T extends PhysicEntity>(e: T) => (fps.add(e), e);
const zq = (deg: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(deg));
const mat = (color: number, roughness = 0.45, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
const DEPTH = 1.0; // the slot between the back panel and the glass
/** A static board in the slot: centre x/y, length, thickness, angle (degrees about z). */
const board = (x: number, y: number, len: number, thick: number, deg: number, m: THREE.Material, restitution = 0.3) =>
  tune(add(new Box({ width: len, height: thick, depth: DEPTH, mass: 0, material: m, position: new THREE.Vector3(x, y, 0), quaternion: zq(deg) })), 0.4, restitution);
const hinge = (e: PhysicEntity, pivotLocal: THREE.Vector3) => {
  const c = new bullet.btHingeConstraint(e.body, new bullet.btVector3(pivotLocal.x, pivotLocal.y, pivotLocal.z), new bullet.btVector3(0, 0, 1));
  fps.world.addConstraint(c, true);
  return c;
};

// Floor.
const tiles = document.createElement('canvas');
tiles.width = tiles.height = 256;
const tg = tiles.getContext('2d')!;
tg.fillStyle = '#f6e7d8';
tg.fillRect(0, 0, 256, 256);
tg.fillStyle = '#efd9c4';
tg.fillRect(0, 0, 128, 128);
tg.fillRect(128, 128, 128, 128);
const tileTex = new THREE.CanvasTexture(tiles);
tileTex.colorSpace = THREE.SRGBColorSpace;
tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping;
tileTex.repeat.set(80, 80);
tileTex.anisotropy = 8;
tune(add(new Box({ width: 160, height: 1, depth: 160, mass: 0, material: new THREE.MeshStandardMaterial({ color: 0xffffff, map: tileTex, roughness: 0.9 }), position: new THREE.Vector3(0, -0.5, 0) })), 0.6, 0.2);

// The machine's frame: a back panel, and glass in front of everything above the flood's exit.
const panelMat = mat(0x1b1f3b, 0.75, { emissive: 0x0b0d1c });
const W0 = -5.0, W1 = 4.2, TOP = 12.8, GLASS_FROM = 2.6;
tune(add(new Box({ width: W1 - W0, height: TOP, depth: 0.2, mass: 0, material: panelMat, position: new THREE.Vector3((W0 + W1) / 2, TOP / 2, -DEPTH / 2 - 0.1) })), 0.3, 0.2);
const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xdff6ff, roughness: 0.05, transparent: true, opacity: 0.1, depthWrite: false });
const glass = add(new Box({ width: W1 - W0, height: TOP - GLASS_FROM, depth: 0.06, mass: 0, material: glassMat, position: new THREE.Vector3((W0 + W1) / 2, (TOP + GLASS_FROM) / 2, DEPTH / 2 + 0.03) }));
tune(glass, 0.2, 0.2);
glass.three.castShadow = false;
glass.three.receiveShadow = false;
const edgeMat = mat(0xffffff, 0.3);
for (const x of [W0, W1]) board(x, TOP / 2, TOP, 0.2, 90, edgeMat);

// 1. The wrecking ball on a hinge, launched from 50 degrees, and four balls on a shelf.
const PIVOT = new THREE.Vector3(-2.6, 11.8, 0);
const ROPE = 1.9;
const WRECK_R = 0.38;
const start = THREE.MathUtils.degToRad(50);
const LAUNCH = 4.5; // m/s along the swing at release, so the hit comes within half a second
const wreckAt = PIVOT.clone().add(new THREE.Vector3(-Math.sin(start) * ROPE, -Math.cos(start) * ROPE, 0));
let wreck: PhysicEntity | null = null; // added by go(), after the hopper has settled
const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 8), mat(0xdee2e6, 0.3, { metalness: 0.5 }));
rod.onBeforeRender = () => {
  const p = wreck?.three.position ?? wreckAt;
  rod.position.copy(PIVOT).add(p).multiplyScalar(0.5);
  rod.scale.y = PIVOT.distanceTo(p);
  rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p.clone().sub(PIVOT).normalize());
};
rod.frustumCulled = false;
fps.scene.add(rod);
const pivotCap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 8), edgeMat);
pivotCap.position.copy(PIVOT);
fps.scene.add(pivotCap);
board(-1.6, 12.0, 2.4, 0.25, 0, edgeMat); // the beam the pivot hangs from
const SHELF_Y = 9.5;
board(-1.55, SHELF_Y - 0.1, 3.5, 0.2, 0, mat(0xff9f1c, 0.4)); // x from -3.3 to 0.2
const BALL_R = 0.2;
const chainColours = [0xff3864, 0x2de2e6, 0xf6f740, 0x9d4edd];
const chain: PhysicEntity[] = [];
for (let k = 0; k < 4; k++) {
  const x = PIVOT.x + WRECK_R + BALL_R + 0.02 + k * (2 * BALL_R + 0.01);
  const b = add(new Sphere({ radius: BALL_R, mass: 0.6, material: mat(chainColours[k], 0.15, { emissive: chainColours[k], emissiveIntensity: 0.12 }), position: new THREE.Vector3(x, SHELF_Y + BALL_R, 0) }));
  tune(b, 0.3, 0.7);
  b.body.setRollingFriction(0.001);
  chain.push(b);
}

// 2. The peg field, between x 0.0 and 3.9, and a funnel under it.
const pegMat = mat(0xffffff, 0.25, { emissive: 0x30304a });
const PEG_TOP = 8.9;
for (let row = 0; row < 3; row++) {
  for (let col = 0; col < 8; col++) {
    const x = 0.22 + col * 0.56 + (row % 2) * 0.28;
    if (x < 0.5 || x > 3.4) continue;
    if (row === 2 && (x < 0.9 || x > 2.7)) continue; // clear of the funnel's slopes
    tune(add(new Sphere({ radius: 0.09, mass: 0, material: pegMat, position: new THREE.Vector3(x, PEG_TOP - row * 0.55, 0) })), 0.3, 0.55);
  }
}
const sideMat = mat(0x3a86ff, 0.4);
board(-0.05, 8.35, 1.7, 0.14, 90, sideMat); // left of the pegs, from 7.5 to 9.2
board(3.95, 8.6, 2.6, 0.14, 90, sideMat);
board(0.6, 7.25, 1.6, 0.14, -32, sideMat); // funnel: opening from x 1.28 to 2.3
board(3.15, 7.25, 1.95, 0.14, 35, sideMat);

// 3. The spinner: a paddle on a free hinge, struck near the tip of its right arm.
const SPIN_AT = new THREE.Vector3(1.1, 6.05, 0);
const spinner = add(new Box({ width: 1.6, height: 0.14, depth: 0.8, mass: 0.5, material: mat(0x06d6a0, 0.35), position: SPIN_AT, quaternion: zq(-12) }));
tune(spinner, 0.3, 0.4);
spinner.body.setDamping(0, 0.15);
hinge(spinner, new THREE.Vector3(0, 0, 0));
const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, DEPTH, 16).rotateX(Math.PI / 2), edgeMat);
hub.position.copy(SPIN_AT);
fps.scene.add(hub);

// 4. The chute, falling left to the tray's landing pad.
const chuteMat = mat(0xffbe0b, 0.35);
const TRAY_Y = 3.3; // the tray's top surface
const CHUTE_FOOT = -1.45;
const chuteRun = 3.75 - CHUTE_FOOT;
const SLOPE = THREE.MathUtils.degToRad(18);
const chuteLen = chuteRun / Math.cos(SLOPE);
const chuteMid = new THREE.Vector3((3.75 + CHUTE_FOOT) / 2, TRAY_Y + 0.4 + (chuteRun / 2) * Math.tan(SLOPE), 0);
board(chuteMid.x + 0.08 * Math.sin(SLOPE), chuteMid.y - 0.08 * Math.cos(SLOPE), chuteLen, 0.16, 18, chuteMat, 0.15);
board(3.9, chuteMid.y + 1.4, 1.8, 0.14, 90, sideMat);

// 5. The hopper: marbles on a tray hinged at its middle, resting on a stop under its left end
// because the marbles sit left of the hinge. Weight landing on its bare right end tips it.
const TRAY_AT = new THREE.Vector3(-3.15, TRAY_Y - 0.06, 0); // the hinge
const TRAY_FROM = -4.65, TRAY_TO = -0.6; // a long bare pad on the right, under the chute's foot
const TRAY_LEN = TRAY_TO - TRAY_FROM;
const trayMid = (TRAY_FROM + TRAY_TO) / 2;
const tray = add(new Box({ width: TRAY_LEN, height: 0.12, depth: DEPTH - 0.04, mass: 0.6, material: mat(0xfb5607, 0.4), position: new THREE.Vector3(trayMid, TRAY_AT.y, 0) }));
tune(tray, 0.05, 0.1); // slick, so the flood pours as soon as it tips
hinge(tray, new THREE.Vector3(TRAY_AT.x - trayMid, 0, 0));
const trayHub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, DEPTH, 16).rotateX(Math.PI / 2), edgeMat);
trayHub.position.copy(TRAY_AT);
fps.scene.add(trayHub);
board(TRAY_FROM + 0.15, TRAY_Y - 0.12 - 0.3, 0.6, 0.12, 90, edgeMat); // the stop
const HOP_L = TRAY_FROM, HOP_R = TRAY_AT.x + 1.05;
const hopMat = mat(0xffffff, 0.2, { transparent: true, opacity: 0.35 });
board(HOP_R + 0.06, TRAY_Y + 0.1 + 1.65, 3.3, 0.12, 90, hopMat); // right wall, just clear of the tray
board(HOP_L - 0.06, TRAY_Y + 1.7, 3.4, 0.12, 90, hopMat);
const MARBLE_R = 0.13;
const flood: PhysicEntity[] = [];
const floodMats = Array.from({ length: 12 }, (_, i) => mat(new THREE.Color().setHSL(i / 12, 0.85, 0.58).getHex(), 0.15));
for (let row = 0; row < 11; row++) {
  for (let col = 0; col < 10; col++) {
    const x = HOP_L + 0.18 + col * 0.27 + (row % 2) * 0.12;
    if (x > HOP_R - 0.15) continue;
    const z = ((col + row) % 3 - 1) * 0.25;
    const m = add(new Sphere({ radius: MARBLE_R, mass: 0.05, material: floodMats[(col + row * 3) % 12], position: new THREE.Vector3(x, TRAY_Y + 0.15 + row * 0.27, z) }));
    tune(m, 0.3, 0.45);
    m.body.setRollingFriction(0.001);
    flood.push(m);
  }
}
// A staircase under the tray's right end, stepping down towards the camera: the flood cascades out of the slot.
const stairMat = mat(0x8338ec, 0.5);
for (let k = 0; k < 5; k++) {
  const h = 1.55 - k * 0.3;
  tune(add(new Box({ width: 2.4, height: h, depth: 0.7, mass: 0, material: k % 2 ? stairMat : mat(0xb983ff, 0.5), position: new THREE.Vector3(-0.55, h / 2, -0.15 + k * 0.7) })), 0.4, 0.3);
}

fps.scene.add(defaultLights({ shadowExtent: 10, shadowNormalBias: 0, shadowCenter: new THREE.Vector3(-0.4, 6, 0) }));
fps.scene.add(new THREE.HemisphereLight(0xfff0e0, 0x4a3a6a, 0.7));

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 200);
camera.position.set(0, 6.5, 22);
camera.lookAt(0, 6.5, 0);
document.body.appendChild(fps.start({ camera }));

const angleZ = (e: PhysicEntity) => +new THREE.Euler().setFromQuaternion(e.three.quaternion, 'ZYX').z.toFixed(4);
const v3 = (v: THREE.Vector3) => [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)];

declare global {
  interface Window {
    __scene: unknown;
  }
}
window.__scene = {
  ready: () => loaded && !document.body.textContent?.includes('Loading…'),
  go() {
    // The hopper's marbles are poured in loose; two simulated seconds settle them before the shot.
    for (let i = 0; i < SETTLE_STEPS; i++) fps.world.stepSimulation(1 / 60, 0);
    wreck = add(new Sphere({ radius: WRECK_R, mass: 6, material: mat(0xffc43d, 0.2, { metalness: 0.35, emissive: 0x3a2a00 }), position: wreckAt }));
    tune(wreck, 0.3, 0.6);
    hinge(wreck, PIVOT.clone().sub(wreckAt));
    wreck.body.setLinearVelocity(new bullet.btVector3(Math.cos(start) * LAUNCH, -Math.sin(start) * LAUNCH, 0));
    fps.paused = false;
  },
  probe: () => ({
    wreck: wreck ? v3(wreck.three.position) : v3(wreckAt),
    chain: chain.map((b) => v3(b.three.position)),
    spinner: angleZ(spinner),
    tray: angleZ(tray),
    flood: flood.map((m) => v3(m.three.position)),
  }),
  layout: () => ({ pivot: v3(PIVOT), spinner: v3(SPIN_AT), tray: v3(TRAY_AT), trayY: TRAY_Y, hopper: [HOP_L, HOP_R], marbles: flood.length }),
  setCamera(pos: number[], look: number[], fov?: number) {
    camera.position.set(pos[0], pos[1], pos[2]);
    camera.lookAt(look[0], look[1], look[2]);
    if (fov && fov !== camera.fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  },
};
