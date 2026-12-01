import * as THREE from 'three';

/**
 * Paints a lit stage for `scene.background`, for a scene looked at from above such as a board
 * game: a pool of light from `centre` out to `edge`, a faint diagonal `lattice`, and darkened
 * corners. All three are CSS colours.
 *
 * A background texture is stretched to the canvas, not fitted, which a soft gradient survives
 * and a picture would not.
 */
export function stageBackdrop(centre: string, edge: string, lattice: string): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // The pool of light, slightly above centre — the board sits a little high on screen once the
  // score line is above it.
  const pool = ctx.createRadialGradient(size / 2, size * 0.46, size * 0.05, size / 2, size * 0.5, size * 0.74);
  pool.addColorStop(0, centre);
  pool.addColorStop(1, edge);
  ctx.fillStyle = pool;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = lattice;
  ctx.lineWidth = 1;
  for (let i = -size; i < size * 2; i += 26) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }

  // Corners darker than the gradient alone would leave them, so the lattice fades out rather than
  // running off the edge of the screen.
  const vignette = ctx.createRadialGradient(size / 2, size / 2, size * 0.28, size / 2, size / 2, size * 0.78);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
