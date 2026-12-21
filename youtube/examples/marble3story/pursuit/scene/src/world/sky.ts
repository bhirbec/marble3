// The sky: a low sun, warm haze at the horizon, and a ringed giant drawn analytically at infinity, so
// it holds its direction however far the camera flies and stays crisp at any lens. It is lit by the
// same sun as the ground, behind a little of this planet's air.
import * as THREE from 'three';

export const SUN = new THREE.Vector3(-0.72, 0.245, -0.62).normalize();
export const PLANET = new THREE.Vector3(0.86, 0.33, -0.3).normalize();
export const HORIZON = new THREE.Color(0.93, 0.66, 0.46);

const vertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
    vec4 p = projectionMatrix * viewMatrix * vec4((modelMatrix * vec4(position, 1.0)).xyz, 1.0);
    gl_Position = p.xyww;
  }`;

const fragment = /* glsl */ `
  uniform vec3 uSun;
  uniform vec3 uPlanet;
  uniform vec3 uRingNormal;
  uniform float uRadius;
  uniform float uGain;
  varying vec3 vDir;

  vec3 skyColour(vec3 v) {
    float h = clamp(v.y, -0.2, 1.0);
    vec3 zenith = vec3(0.10, 0.22, 0.42);
    vec3 mid = vec3(0.36, 0.50, 0.66);
    vec3 horizon = vec3(${HORIZON.r.toFixed(3)}, ${HORIZON.g.toFixed(3)}, ${HORIZON.b.toFixed(3)});
    vec3 c = mix(horizon, mid, smoothstep(0.0, 0.18, h));
    c = mix(c, zenith, smoothstep(0.15, 0.85, h));
    float s = max(dot(v, uSun), 0.0);
    c += vec3(1.0, 0.62, 0.32) * (0.55 * pow(s, 8.0) + 0.35 * pow(s, 64.0)) * (1.0 - 0.6 * smoothstep(0.0, 0.5, h));
    c += vec3(1.0, 0.9, 0.75) * smoothstep(0.99955, 0.99985, s) * 18.0;
    // Below the horizon: the haze the distant dunes fade into.
    c = mix(c, horizon * 0.92, smoothstep(0.0, -0.06, v.y));
    return c;
  }

  // Bands of a gas giant, along its axis.
  vec3 giant(float lat) {
    float b = 0.5 + 0.22 * sin(lat * 23.0) + 0.14 * sin(lat * 51.0 + 1.3) + 0.08 * sin(lat * 97.0);
    return mix(vec3(0.56, 0.62, 0.78), vec3(0.86, 0.80, 0.72), b);
  }

  void main() {
    vec3 v = normalize(vDir);
    vec3 col = skyColour(v);
    // Air between us and the giant: it reads far, and sinks into the haze near the horizon.
    float air = smoothstep(0.02, 0.32, v.y);
    vec3 C = uPlanet;
    float R = uRadius;
    float tc = dot(C, v);
    float d2 = dot(C, C) - tc * tc;
    float tPlanet = 1e9;
    if (d2 < R * R) tPlanet = tc - sqrt(R * R - d2);
    float tRing = dot(C, uRingNormal) / dot(v, uRingNormal);
    vec3 ringHit = v * tRing;
    float rr = length(ringHit - C) / R;
    bool ringSeen = tRing > 0.0 && rr > 1.32 && rr < 2.35;
    vec3 add = vec3(0.0);
    if (tPlanet < 1e8) {
      vec3 p = v * tPlanet;
      vec3 n = normalize(p - C);
      float lit = smoothstep(-0.08, 0.35, dot(n, uSun));
      float lat = dot(n, uRingNormal);
      // The rings' shadow across the disc.
      float ts = dot(C - p, uRingNormal) / dot(uSun, uRingNormal);
      float sr = length(p + uSun * ts - C) / R;
      float shade = ts > 0.0 && sr > 1.32 && sr < 2.35 ? 0.35 : 1.0;
      float limb = pow(1.0 - max(dot(n, -v), 0.0), 3.0);
      add = giant(lat) * lit * shade * 0.62 + vec3(0.5, 0.65, 1.0) * limb * lit * 0.35;
      // Its night side still hides the sky behind it a little.
      col *= mix(1.0, 0.82, air);
    }
    if (ringSeen && tRing < tPlanet) {
      float band = 0.55 + 0.25 * sin(rr * 41.0) + 0.15 * sin(rr * 97.0 + 0.7) - 0.4 * smoothstep(1.74, 1.78, rr) * smoothstep(1.86, 1.82, rr);
      float edge = smoothstep(1.32, 1.4, rr) * smoothstep(2.35, 2.22, rr);
      // In the planet's shadow?
      vec3 q = ringHit - C;
      float tq = dot(q, uSun);
      float inShadow = (tq < 0.0 && length(q - uSun * tq) < R) ? 0.2 : 1.0;
      add += vec3(0.93, 0.84, 0.7) * band * edge * inShadow * 0.5;
    }
    col = mix(col, col + add, 0.82 * air * uGain);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export class Sky {
  readonly mesh: THREE.Mesh;

  constructor() {
    // The rings' plane, tilted so they open towards the viewer as a wide ellipse.
    const ringNormal = new THREE.Vector3(0.22, 0.93, 0.3).normalize();
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: {
        uSun: { value: SUN },
        uPlanet: { value: PLANET },
        uRingNormal: { value: ringNormal },
        uRadius: { value: Math.sin(THREE.MathUtils.degToRad(5.3)) },
        uGain: { value: 1 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.onBeforeRender = (_r, _s, camera) => this.mesh.position.copy(camera.position);
    this.mesh.scale.setScalar(5000);
  }
}
