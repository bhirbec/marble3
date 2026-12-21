// The series' look: a low hard sun, a cool rim, and three's own post-processing passes run through
// Marble3's `renderFrame` hook: depth of field for the small things, bloom for the neon, one grade.
import * as THREE from 'three';
import type { FPS } from 'marble3';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** What a shot may set per frame beside the camera; every field is optional and holds until changed. */
export type Aux = {
  /** Focus distance in world units, and the lens opening: 0 is everything sharp. */
  focus?: number;
  aperture?: number;
  /** 1 is the picture, 0 is black. */
  fade?: number;
  exposure?: number;
  bloom?: number;
  /** Centre x, y, z and half-size of the patch the sun's shadow map covers. */
  shadow?: [number, number, number, number];
};

const Grade = {
  uniforms: {
    tDiffuse: { value: null },
    fade: { value: 1 },
    time: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  // A whisper of lateral colour at the corners, a vignette, cool shadows, grain that moves with the frame.
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float fade;
    uniform float time;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * r2 * 0.004;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= 1.0 - 0.42 * smoothstep(0.10, 0.62, r2);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col += vec3(0.0006, 0.0011, 0.0030) * (1.0 - smoothstep(0.0, 0.08, l));
      col *= 1.0 + 0.02 * (hash(vUv * vec2(1920.0, 1080.0) + time) - 0.5);
      gl_FragColor = vec4(max(col * fade, 0.0), 1.0);
    }`,
};

export class Look {
  readonly sun = new THREE.DirectionalLight(0xfff0dc, 3.0);
  readonly rim = new THREE.DirectionalLight(0x9db4f0, 0.55);
  readonly fill = new THREE.HemisphereLight(0xa9b6d6, 0x3a332c, 0.12);
  /** The direction sunlight travels from: low over the hills, so every block throws a long shadow. */
  readonly sunFrom = new THREE.Vector3(-0.62, 0.36, -0.7).normalize();
  private composer: EffectComposer;
  private bokeh: BokehPass;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;

  /** `samples` is the multisampling of the composer's targets: 4 for film, fewer in real time. */
  constructor(private fps: FPS, camera: THREE.PerspectiveCamera, hideForDepth: THREE.Object3D[] = [], samples = 4) {
    const { renderer, scene } = fps;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.setClearColor(0x000000);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.00015;
    scene.add(this.sun, this.sun.target, this.rim, this.rim.target, this.fill);
    this.rim.position.copy(this.sunFrom).multiplyScalar(-100).setY(55);
    this.setShadow(88, 40, 88, 92);

    const buffer = renderer.getDrawingBufferSize(new THREE.Vector2());
    // Four samples: the composer's targets have no canvas antialiasing of their own, and voxels are all edges.
    const target = new THREE.WebGLRenderTarget(buffer.x, buffer.y, { type: THREE.HalfFloatType, samples });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bokeh = new BokehPass(scene, camera, { focus: 10, aperture: 0, maxblur: 0.012 });
    // The depth pass draws every object with a depth material, which would put the sky box in front of the lens.
    const depth = this.bokeh.render.bind(this.bokeh);
    this.bokeh.render = (...args) => {
      for (const o of hideForDepth) o.visible = false;
      depth(...args);
      for (const o of hideForDepth) o.visible = true;
    };
    this.bokeh.enabled = false;
    this.composer.addPass(this.bokeh);
    this.bloom = new UnrealBloomPass(buffer.clone(), 0.55, 0.5, 1.2);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(Grade);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.resize(window.innerWidth, window.innerHeight);
    fps.onResizeHook = (w, h) => this.resize(w, h);
    fps.renderFrame = () => this.composer.render();
  }

  private resize(w: number, h: number) {
    this.composer.setPixelRatio(this.fps.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }

  /** Moves the sun's shadow map over the patch a shot looks at: a wide patch for the world, a small one for a close-up. */
  setShadow(x: number, y: number, z: number, extent: number) {
    const { sun } = this;
    sun.target.position.set(x, y, z);
    sun.position.copy(sun.target.position).addScaledVector(this.sunFrom, 220);
    const c = sun.shadow.camera;
    c.left = c.bottom = -extent;
    c.right = c.top = extent;
    c.near = 1;
    c.far = 440;
    c.updateProjectionMatrix();
    sun.shadow.normalBias = 0.0009 * extent;
  }

  set(aux: Aux, time: number) {
    if (aux.shadow) this.setShadow(...aux.shadow);
    if (aux.aperture !== undefined) {
      this.bokeh.enabled = aux.aperture > 0;
      (this.bokeh.uniforms as Record<string, { value: number }>).aperture.value = aux.aperture;
    }
    if (aux.focus !== undefined) (this.bokeh.uniforms as Record<string, { value: number }>).focus.value = aux.focus;
    if (aux.fade !== undefined) this.grade.uniforms.fade.value = aux.fade;
    if (aux.exposure !== undefined) this.fps.renderer.toneMappingExposure = aux.exposure;
    if (aux.bloom !== undefined) this.bloom.strength = aux.bloom;
    this.grade.uniforms.time.value = time % 97;
  }
}
