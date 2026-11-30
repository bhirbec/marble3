import * as THREE from 'three';

// A transient scene effect (tracer / impact spark): fades out over `life`, optionally scaling s0 → s1.
type Fx = {
  obj: THREE.Mesh | THREE.Line;
  mat: THREE.Material & { opacity: number };
  t: number;
  life: number;
  s0: number;
  s1: number;
  peak: number;
};

/* The transient world effects a shot spawns: a coloured tracer line from the muzzle to the hit point,
   and an impact spark where it lands. Each fades over a fraction of a second (the impact also grows),
   then is removed + disposed. Owns its own pool + lifecycle — the combat controller just calls
   tracer()/impact() per shot and update()/dispose() from its own. */
export class ShotEffects {
  private fx: Fx[] = [];

  constructor(private scene: THREE.Scene) {}

  // A thin coloured line from `from` to `to` that fades over ~0.05s.
  tracer(from: THREE.Vector3, to: THREE.Vector3, color: number) {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.fx.push({ obj: line, mat, t: 0.05, life: 0.05, s0: 1, s1: 1, peak: 0.8 });
  }

  // A spark at the hit point that expands + fades over ~0.15s.
  impact(pos: THREE.Vector3, color: number) {
    const geo = new THREE.SphereGeometry(0.12, 8, 8);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7 });
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(pos);
    this.scene.add(m);
    this.fx.push({ obj: m, mat, t: 0.15, life: 0.15, s0: 0.4, s1: 1.8, peak: 0.7 });
  }

  // Fade (and optionally grow) each live effect; remove + dispose when its life runs out.
  update(delta: number) {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t -= delta;
      const k = Math.max(0, f.t / f.life);
      f.mat.opacity = k * f.peak;
      const s = f.s0 + (f.s1 - f.s0) * (1 - k);
      f.obj.scale.setScalar(s);
      if (f.t <= 0) {
        this.scene.remove(f.obj);
        f.obj.geometry.dispose();
        f.mat.dispose();
        this.fx.splice(i, 1);
      }
    }
  }

  dispose() {
    for (const f of this.fx) { this.scene.remove(f.obj); f.obj.geometry.dispose(); f.mat.dispose(); }
    this.fx = [];
  }
}
