// The deep's look: light falling from a surface far above, water that swallows distance, and three's
// post-processing passes run through Marble3's `renderFrame` hook: depth of field, bloom, one grade.
import * as THREE from 'three';
import type { FPS } from 'marble3';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** What a shot sets beside the camera. A setting holds until a shot changes it, so every shot states all of them. */
export type Lens = {
  /** Focus distance in world units, and the lens opening: 0 is everything sharp. */
  focus: number;
  aperture: number;
  bloom: number;
};

export const WATER = new THREE.Color(0x031a24);

const Grade = {
  uniforms: {
    tDiffuse: { value: null },
    fade: { value: 1 },
    time: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  // Water takes the red first: shadows go teal. A vignette, a trace of lateral colour, grain that moves.
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float fade;
    uniform float time;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * r2 * 0.005;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= 1.0 - 0.55 * smoothstep(0.08, 0.60, r2);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, col * vec3(0.80, 1.02, 1.10), 1.0 - smoothstep(0.0, 0.35, l));
      col += vec3(0.0004, 0.0016, 0.0024) * (1.0 - smoothstep(0.0, 0.06, l));
      col *= 1.0 + 0.025 * (hash(vUv * vec2(1080.0, 1920.0) + time) - 0.5);
      gl_FragColor = vec4(max(col * fade, 0.0), 1.0);
    }`,
};

export class Look {
  /** What is left of the sun this far down: it falls almost straight, and it is blue. */
  readonly surface = new THREE.DirectionalLight(0x8fd0e6, 1.5);
  readonly fill = new THREE.HemisphereLight(0x2c7186, 0x0a2630, 0.6);
  private composer: EffectComposer;
  private bokeh: BokehPass;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;

  constructor(private fps: FPS, camera: THREE.PerspectiveCamera) {
    const { renderer, scene } = fps;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(WATER);
    scene.fog = new THREE.FogExp2(WATER, 0.0125);

    const { surface } = this;
    surface.castShadow = true;
    surface.shadow.mapSize.set(4096, 4096);
    surface.shadow.bias = -0.0002;
    surface.shadow.normalBias = 0.05;
    surface.target.position.set(0, 18, 4);
    surface.position.set(14, 150, 26);
    const c = surface.shadow.camera;
    c.left = c.bottom = -46;
    c.right = c.top = 46;
    c.near = 1;
    c.far = 260;
    scene.add(surface, surface.target, this.fill);

    const buffer = renderer.getDrawingBufferSize(new THREE.Vector2());
    // Four samples: the composer's targets have no canvas antialiasing of their own, and voxels are all edges.
    const target = new THREE.WebGLRenderTarget(buffer.x, buffer.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bokeh = new BokehPass(scene, camera, { focus: 10, aperture: 0, maxblur: 0.012 });
    this.bokeh.enabled = false;
    this.composer.addPass(this.bokeh);
    this.bloom = new UnrealBloomPass(buffer.clone(), 0.6, 0.55, 1.0);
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

  /** The lens for this picture, how much of it is left by the closing fade, and the time its grain is drawn at. */
  set(lens: Lens, fade: number, time: number) {
    const uniforms = this.bokeh.uniforms as Record<string, { value: number }>;
    this.bokeh.enabled = lens.aperture > 0;
    uniforms.aperture.value = lens.aperture;
    uniforms.focus.value = lens.focus;
    this.bloom.strength = lens.bloom;
    this.grade.uniforms.fade.value = fade;
    this.grade.uniforms.time.value = time % 97;
  }
}
