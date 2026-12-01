/* The five logos: three marbles at rest, two on the ground and the accent one on top, drawn five
   ways. Colours come from CSS variables (--m3-logo-*, set per style and per light/dark in
   custom.css), so a logo follows the page. public/logo.svg is the prism one with fixed colours. */

export type ArtId = 'prism' | 'blueprint' | 'arcade' | 'paper' | 'nebula';

const R = 10;
const f = (n: number) => +n.toFixed(2);

type Marble = { cx: number; cy: number; accent?: boolean };

export const MARBLES: Marble[] = [
  { cx: -R, cy: 0 },
  { cx: R, cy: 0 },
  { cx: 0, cy: f(-R * Math.sqrt(3)), accent: true },
];

const [X, Y, W, H] = [-2 * R, MARBLES[2].cy - R, 4 * R, R - (MARBLES[2].cy - R)];

/** One marble: body, a shade crescent away from the light, a cat's-eye swirl, and a highlight. */
export const marble = ({ cx, cy, accent }: Marble, r = R) => {
  const p = (x: number, y: number) => `${f(cx + x * r)} ${f(cy + y * r)}`;
  const [ix, iy, ir] = [cx - 0.17 * r, cy - 0.17 * r, 0.74 * r];
  const shade =
    `M${f(cx - r)} ${f(cy)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z` +
    `M${f(ix - ir)} ${f(iy)}a${f(ir)} ${f(ir)} 0 1 1 ${f(2 * ir)} 0a${f(ir)} ${f(ir)} 0 1 1 ${f(-2 * ir)} 0Z`;
  const swirl = `M${p(-0.66, 0.26)}C${p(-0.3, -0.42)} ${p(0.02, 0.42)} ${p(0.66, -0.26)}C${p(0.02, 0.7)} ${p(-0.3, -0.14)} ${p(-0.66, 0.26)}Z`;
  return (
    `<g class="m${accent ? ' a' : ''}">` +
    `<circle class="b" cx="${cx}" cy="${cy}" r="${r}"/>` +
    `<path class="s" fill-rule="evenodd" d="${shade}"/>` +
    `<path class="w" d="${swirl}"/>` +
    `<ellipse class="h" cx="${f(cx - 0.4 * r)}" cy="${f(cy - 0.42 * r)}" rx="${f(0.24 * r)}" ry="${f(0.14 * r)}" transform="rotate(-38 ${f(cx - 0.4 * r)} ${f(cy - 0.42 * r)})"/>` +
    `</g>`
  );
};

const bodies = MARBLES.map((m) => marble(m)).join('');
const outlines = MARBLES.map((m) => `<circle cx="${m.cx}" cy="${m.cy}" r="${R}"/>`).join('');
const ground = `<ellipse class="g" cx="0" cy="${R + 0.6}" rx="${f(R * 1.9)}" ry="1.6"/>`;

const frame = (pad: number, body: string, label: string) =>
  `<svg class="m3-logo" viewBox="${f(X - pad)} ${f(Y - pad)} ${f(W + pad * 2)} ${f(H + pad * 2)}" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

// A tilted orbit round the stack; the moon, a small marble, sits 200° round from its right end.
const ORBIT = (() => {
  const [cx, cy, rx, ry, tilt] = [0, Y + H * 0.58, W * 0.66, H * 0.2, -14];
  const [t, r] = [(200 * Math.PI) / 180, (tilt * Math.PI) / 180];
  const [ex, ey] = [rx * Math.cos(t), ry * Math.sin(t)];
  return { cx, cy, rx, ry, tilt, moon: [cx + ex * Math.cos(r) - ey * Math.sin(r), cy + ex * Math.sin(r) + ey * Math.cos(r)] };
})();

export const LOGOS: Record<ArtId, string> = {
  // Glossy glass: a shaded body, a swirl, a highlight, a soft shadow on the ground.
  prism: frame(1.5, `<g class="m3-prism" stroke-width="0.7">${ground}${bodies}</g>`, 'Marble3'),

  // A drafting sheet: outlines, with a dimension line under the stack.
  blueprint: frame(
    3,
    `<g class="m3-blueprint" stroke-width="0.8">${bodies}</g>` +
      `<g class="m3-blueprint-dim" stroke-width="0.5"><path d="M${X} ${R + 3}H${X + W}M${X} ${R + 1.8}v2.4M${X + W} ${R + 1.8}v2.4"/></g>`,
    'Marble3',
  ),

  // Flat arcade colours, a thick outline and a hard drop shadow.
  arcade: frame(3, `<g class="m3-arcade-shadow" transform="translate(2.4 2.4)">${outlines}</g><g class="m3-arcade" stroke-width="1.5">${bodies}</g>`, 'Marble3'),

  // Paper cut-outs: tonal discs, a hairline, and a second ink slightly off register.
  paper: frame(
    2,
    `<g class="m3-paper" stroke-width="0.45">${ground}${bodies}</g><g class="m3-paper-ink" fill="none" stroke-width="0.45" transform="translate(0.7 0.5)">${outlines}</g>`,
    'Marble3',
  ),

  // Glowing glass, with a small marble on an orbit round the stack.
  nebula: frame(
    ORBIT.rx - W / 2 + 3,
    `<ellipse class="m3-nebula-orbit" cx="${ORBIT.cx}" cy="${f(ORBIT.cy)}" rx="${f(ORBIT.rx)}" ry="${f(ORBIT.ry)}" transform="rotate(${ORBIT.tilt} ${ORBIT.cx} ${f(ORBIT.cy)})" fill="none" stroke-width="0.7"/>` +
      `<g class="m3-nebula" stroke-width="0.8">${bodies}</g>` +
      `<circle class="m3-nebula-moon" cx="${f(ORBIT.moon[0])}" cy="${f(ORBIT.moon[1])}" r="2.2"/>`,
    'Marble3',
  ),
};
