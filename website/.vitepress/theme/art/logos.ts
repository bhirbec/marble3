import { CLUSTER, bounds, quads, type Box } from './iso';

/* The five logos: one cube cluster, five ways of drawing it. Colours come from CSS variables
   (--wm-logo-*, set per style and per light/dark in custom.css), so a logo follows the page. */

const S = 10;
const [X, Y, W, H] = bounds(CLUSTER, S);

const faces = (boxes: Box[], extra = '') =>
  quads(boxes, S)
    .map((q) => `<path class="${q.face[0]}${q.box.accent ? ' a' : ''}" d="${q.d}"${extra}/>`)
    .join('');

const frame = (pad: number, body: string, label: string) =>
  `<svg class="wm-logo" viewBox="${(X - pad).toFixed(1)} ${(Y - pad).toFixed(1)} ${(W + pad * 2).toFixed(1)} ${(H + pad * 2).toFixed(1)}" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

// The moon sits on the ellipse, 200° round from its right end, after the tilt.
const ORBIT = (() => {
  const [cx, cy, rx, ry, tilt] = [X + W / 2, Y + H * 0.6, W * 0.62, H * 0.17, -16];
  const [t, r] = [(200 * Math.PI) / 180, (tilt * Math.PI) / 180];
  const [ex, ey] = [rx * Math.cos(t), ry * Math.sin(t)];
  return { cx, cy, rx, ry, tilt, moon: [cx + ex * Math.cos(r) - ey * Math.sin(r), cy + ex * Math.sin(r) + ey * Math.cos(r)] };
})();

export type ArtId = 'prism' | 'blueprint' | 'arcade' | 'paper' | 'nebula';

export const LOGOS: Record<ArtId, string> = {
  // Solid shaded cubes, three tones per face, the crowning cube in the accent colour.
  prism: frame(1, `<g class="wm-prism" stroke-linejoin="round" stroke-width="0.6">${faces(CLUSTER)}</g>`, 'Wasmotion'),

  // A drafting sheet: outlines only, with a dimension line under the assembly.
  blueprint: frame(
    3,
    `<g class="wm-blueprint" stroke-width="0.8" stroke-linejoin="round">${faces(CLUSTER)}</g>` +
      `<g class="wm-blueprint-dim" stroke-width="0.5"><path d="M${X} ${Y + H + 2}H${X + W}M${X} ${Y + H + 0.8}v2.4M${X + W} ${Y + H + 0.8}v2.4"/></g>`,
    'Wasmotion',
  ),

  // Flat arcade colours, a thick outline and a hard drop shadow.
  arcade: frame(
    2.5,
    `<g class="wm-arcade-shadow" transform="translate(2.2 2.2)" stroke-linejoin="round">${faces(CLUSTER)}</g>` +
      `<g class="wm-arcade" stroke-width="1.4" stroke-linejoin="miter" stroke-miterlimit="2">${faces(CLUSTER)}</g>`,
    'Wasmotion',
  ),

  // Folded paper: tonal faces, a hairline, and a second ink slightly off register.
  paper: frame(
    2,
    `<g class="wm-paper" stroke-width="0.45" stroke-linejoin="round">${faces(CLUSTER)}</g>` +
      `<g class="wm-paper-ink" fill="none" stroke-width="0.45" transform="translate(0.6 0.4)">${faces(CLUSTER)}</g>`,
    'Wasmotion',
  ),

  // Glowing edges on a glass body, with a moon on an orbit around the cluster.
  nebula: frame(
    ORBIT.rx - W / 2 + 3,
    `<ellipse class="wm-nebula-orbit" cx="${ORBIT.cx}" cy="${ORBIT.cy}" rx="${ORBIT.rx}" ry="${ORBIT.ry}" transform="rotate(${ORBIT.tilt} ${ORBIT.cx} ${ORBIT.cy})" fill="none" stroke-width="0.7"/>` +
      `<g class="wm-nebula" stroke-width="0.8" stroke-linejoin="round">${faces(CLUSTER)}</g>` +
      `<circle class="wm-nebula-moon" cx="${ORBIT.moon[0].toFixed(2)}" cy="${ORBIT.moon[1].toFixed(2)}" r="1.9"/>`,
    'Wasmotion',
  ),
};
