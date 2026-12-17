import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { FPS } from '../../src/index';
import { GraphicEntity, InstancedBatch, pickInstance } from '../../src/entity';
import { defaultLights } from '../../src/lights';
import { Box } from '../../src/object';

const SIZE = 256;
const N = 64; // an 8 × 8 grid of boxes of varied heights and turns

// One world drawn the ordinary way (a mesh per box) or through one batch, everything else equal.
function scene(batched: boolean) {
  const fps = new FPS();
  fps.renderer.setPixelRatio(1);
  fps.renderer.setSize(SIZE, SIZE);
  const material = new THREE.MeshStandardMaterial({ color: 0xb08a5a, roughness: 0.8 });
  fps.add(new Box({ width: 24, height: 1, depth: 24, mass: 0, position: new THREE.Vector3(0, -0.5, 0), material }));
  const batch = batched ? new InstancedBatch({ geometry: new THREE.BoxGeometry(1, 1, 1), material, capacity: 4 }) : undefined;
  if (batch) fps.add(batch);
  const boxes: Box[] = [];
  for (let i = 0; i < N; i++) {
    const h = 0.5 + ((i * 37) % 11) / 5;
    const position = new THREE.Vector3((i % 8) * 2.5 - 8.75, h / 2, Math.floor(i / 8) * 2.5 - 8.75);
    const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.3);
    const box = batch ? new Box({ width: 1, height: h, depth: 1, mass: 0, position, quaternion, batch })
      : new Box({ width: 1, height: h, depth: 1, mass: 0, position, quaternion, material });
    fps.add(box);
    boxes.push(box);
  }
  fps.add(Object.assign(new GraphicEntity(), { three: defaultLights({ shadowExtent: 20 }) }));
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  camera.position.set(0, 22, 20);
  camera.lookAt(0, 0, 0);
  fps.update();
  return { fps, camera, boxes, batch };
}

// Draw calls of one frame, split into the shadow pass and the main pass.
function drawCalls(fps: FPS, camera: THREE.Camera) {
  const gl = fps.renderer.getContext() as WebGL2RenderingContext;
  const counts = { shadow: 0, main: 0 };
  let inShadow = false;
  const shadowRender = fps.renderer.shadowMap.render;
  fps.renderer.shadowMap.render = (...args) => { inShadow = true; shadowRender.apply(fps.renderer.shadowMap, args); inShadow = false; };
  const names = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const;
  const originals = names.map((name) => gl[name]);
  names.forEach((name, i) => {
    (gl as unknown as Record<string, unknown>)[name] = (...a: unknown[]) => {
      counts[inShadow ? 'shadow' : 'main']++;
      return (originals[i] as (...x: unknown[]) => unknown).apply(gl, a);
    };
  });
  fps.renderer.shadowMap.needsUpdate = true;
  fps.renderer.render(fps.scene, camera);
  names.forEach((name, i) => { (gl as unknown as Record<string, unknown>)[name] = originals[i]; });
  fps.renderer.shadowMap.render = shadowRender;
  return counts;
}

function pixels(fps: FPS, camera: THREE.Camera) {
  fps.renderer.render(fps.scene, camera);
  const gl = fps.renderer.getContext();
  const out = new Uint8Array(SIZE * SIZE * 4);
  gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, out);
  return out;
}

describe('InstancedBatch on a WebGL renderer', () => {
  it('draws the boxes in one call per pass instead of one per box', () => {
    const plain = scene(false);
    const batched = scene(true);
    const a = drawCalls(plain.fps, plain.camera);
    const b = drawCalls(batched.fps, batched.camera);
    // floor + N boxes in each pass, against floor + one batch
    expect(a).toEqual({ shadow: N + 1, main: N + 1 });
    expect(b).toEqual({ shadow: 2, main: 2 });
    plain.fps.dispose();
    batched.fps.dispose();
  });

  it('renders the same image, shadows included, as one mesh per box', () => {
    const plain = scene(false);
    const batched = scene(true);
    const a = pixels(plain.fps, plain.camera);
    const b = pixels(batched.fps, batched.camera);
    let differing = 0;
    let lit = 0;
    for (let i = 0; i < a.length; i += 4) {
      const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      if (d > 8) differing++;
      if (a[i] > 60) lit++;
    }
    expect(lit).toBeGreaterThan(SIZE * SIZE * 0.3); // the scene is in frame
    // The instance matrix is applied in the shader rather than folded into modelMatrix, so a few
    // edge pixels may round differently.
    expect(differing / (SIZE * SIZE)).toBeLessThan(0.002);

    // A hidden box takes its shadow with it in both paths.
    plain.boxes[27].three.visible = false;
    batched.boxes[27].three.visible = false;
    const c = pixels(plain.fps, plain.camera);
    const d = pixels(batched.fps, batched.camera);
    let changed = 0;
    let mismatched = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.abs(a[i] - c[i]) > 8) changed++;
      if (Math.abs(c[i] - d[i]) > 8) mismatched++;
    }
    expect(changed).toBeGreaterThan(50);
    expect(mismatched / (SIZE * SIZE)).toBeLessThan(0.002);
    plain.fps.dispose();
    batched.fps.dispose();
  });

  it('culls a batch by the bounds of its instances, and picks the instance under the cursor', () => {
    const { fps, camera, boxes, batch } = scene(true);
    fps.renderer.render(fps.scene, camera);
    expect(drawCalls(fps, camera).main).toBe(2);
    // Every box moved behind the camera: the batch leaves the frame instead of drawing stale bounds.
    for (const box of boxes) box.position = box.position.add(new THREE.Vector3(0, 0, 400));
    expect(drawCalls(fps, camera).main).toBe(1);
    for (const box of boxes) box.position = box.position.add(new THREE.Vector3(0, 0, -400));

    const target = boxes[45];
    const raycaster = new THREE.Raycaster();
    raycaster.set(new THREE.Vector3(target.position.x, 30, target.position.z), new THREE.Vector3(0, -1, 0));
    const hit = raycaster.intersectObject(batch!.mesh)[0];
    expect(pickInstance(hit)?.entity).toBe(target);
    fps.dispose();
  });
});
