// The film's look: a low warm sun with a shadow map that travels with the camera, a cool sky fill,
// haze, an environment taken from the sky for the ships' metal, and three's post passes through
// Marble3's renderFrame hook: depth of field when a shot asks, bloom for lights, one grade.
import * as THREE from 'three';
import type { FPS } from 'marble3';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

import { HORIZON, SUN } from './sky';

/** What a shot may set beside the camera; every field holds until changed. */
export type Aux = {
  focus?: number;
  aperture?: number;
  fade?: number;
  exposure?: number;
  bloom?: number;
  /** Half the side of the patch the sun's shadow covers, centred ahead of the camera. */
  shadow?: number;
  /** The camera's up: a roll, for a view from the cockpit. */
  up?: [number, number, number];
};

const Grade = {
  uniforms: { tDiffuse: { value: null }, fade: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  // No grain: it is detail the encoder has to spend bits on and the platform's re-encode smears.
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float fade;
    varying vec2 vUv;
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * r2 * 0.0035;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // Warm highlights, teal shadows, gently.
      col = mix(col, col * vec3(0.92, 1.0, 1.08), 0.35 * (1.0 - smoothstep(0.0, 0.35, l)));
      col = mix(col, col * vec3(1.05, 1.0, 0.94), 0.3 * smoothstep(0.35, 0.9, l));
      col *= 1.0 - 0.36 * smoothstep(0.12, 0.62, r2);
      gl_FragColor = vec4(max(col * fade, 0.0), 1.0);
    }`,
};

export class Look {
  readonly sun = new THREE.DirectionalLight(0xffd6a8, 3.1);
  readonly fill = new THREE.HemisphereLight(0xd6c1a6, 0xa8714a, 0.8);
  private composer: EffectComposer;
  private bokeh: BokehPass;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private extent = 70;
  private up = new THREE.Vector3(0, 1, 0);

  constructor(private fps: FPS, private camera: THREE.PerspectiveCamera, sky: THREE.Object3D) {
    const { renderer, scene } = fps;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(HORIZON);
    scene.fog = new THREE.FogExp2(HORIZON.clone().multiplyScalar(0.95), 0.00062);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0002;
    scene.add(this.sun, this.sun.target, this.fill);

    // The sky as the ships' environment, once.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const skyCopy = (sky as THREE.Mesh).clone();
    skyCopy.onBeforeRender = () => {};
    skyCopy.position.set(0, 0, 0);
    skyCopy.scale.setScalar(100);
    envScene.add(skyCopy);
    scene.environment = pmrem.fromScene(envScene, 0, 0.1, 1000).texture;
    scene.environmentIntensity = 0.8;

    const buffer = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(buffer.x, buffer.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bokeh = new BokehPass(scene, camera, { focus: 10, aperture: 0, maxblur: 0.008 });
    const depth = this.bokeh.render.bind(this.bokeh);
    this.bokeh.render = (...args) => {
      sky.visible = false;
      depth(...args);
      sky.visible = true;
    };
    this.bokeh.enabled = false;
    this.composer.addPass(this.bokeh);
    this.bloom = new UnrealBloomPass(buffer.clone(), 0.42, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(Grade);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.resize(window.innerWidth, window.innerHeight);
    fps.onResizeHook = (w, h) => this.resize(w, h);
    fps.renderFrame = () => {
      this.follow();
      this.composer.render();
    };
  }

  private resize(w: number, h: number) {
    this.composer.setPixelRatio(this.fps.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }

  /** Puts the sun's shadow over what the camera sees, snapped to whole shadow texels so its edges hold still. */
  private follow() {
    const cam = this.camera;
    const ahead = new THREE.Vector3();
    cam.getWorldDirection(ahead);
    const centre = cam.position.clone().addScaledVector(ahead, this.extent * 0.75);
    const zAxis = SUN.clone().negate();
    const xAxis = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), zAxis).normalize();
    const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis);
    const texel = (2 * this.extent) / this.sun.shadow.mapSize.x;
    const sx = Math.round(centre.dot(xAxis) / texel) * texel;
    const sy = Math.round(centre.dot(yAxis) / texel) * texel;
    const sz = centre.dot(zAxis);
    centre.copy(xAxis).multiplyScalar(sx).addScaledVector(yAxis, sy).addScaledVector(zAxis, sz);
    this.sun.target.position.copy(centre);
    this.sun.position.copy(centre).addScaledVector(SUN, 400);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -this.extent;
    c.right = c.top = this.extent;
    c.near = 1;
    c.far = 900;
    c.updateProjectionMatrix();
    this.sun.shadow.normalBias = 0.0006 * this.extent;
  }

  /** The camera's up for the next picture (a roll), kept until another is given. */
  get cameraUp() {
    return this.up;
  }

  set(aux: Aux) {
    if (aux.shadow !== undefined) this.extent = aux.shadow;
    if (aux.aperture !== undefined) {
      this.bokeh.enabled = aux.aperture > 0;
      (this.bokeh.uniforms as Record<string, { value: number }>).aperture.value = aux.aperture;
    }
    if (aux.focus !== undefined) (this.bokeh.uniforms as Record<string, { value: number }>).focus.value = aux.focus;
    if (aux.fade !== undefined) this.grade.uniforms.fade.value = aux.fade;
    if (aux.exposure !== undefined) this.fps.renderer.toneMappingExposure = aux.exposure;
    if (aux.bloom !== undefined) this.bloom.strength = aux.bloom;
    if (aux.up) this.up.set(...aux.up);
  }
}
