import * as THREE from 'three';

/* The sky, painted at start-up: Maomi's version used a Milky Way skybox with no recorded licence,
   so this one is a canvas of soft nebula clouds and stars on the inside of a sphere. */
export const nebulaSky = (radius = 1500) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 2048, height: 1024 });
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#04030c';
  c.fillRect(0, 0, 2048, 1024);
  const clouds = ['#5b2fd0', '#1aa59a', '#c0347e', '#2a4fd8'];
  for (let i = 0; i < 26; i++) {
    const [x, y, r] = [Math.random() * 2048, 260 + Math.random() * 500, 120 + Math.random() * 320];
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `${clouds[i % clouds.length]}55`);
    g.addColorStop(1, `${clouds[i % clouds.length]}00`);
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 2600; i++) {
    c.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.7})`;
    const s = Math.random() < 0.04 ? 2 : 1;
    c.fillRect(Math.random() * 2048, Math.random() * 1024, s, s);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 48, 24),
    new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, depthWrite: false, fog: false }),
  );
  sky.rotation.x = Math.PI / 3;
  return sky;
};
