import { bounds, project, quads, type Box } from './iso';

/* The feature cards' small isometric objects, drawn like the logo so each style restyles them
   (--m3-icon-* in custom.css). */

const S = 10;

/** `room` widens the frame for what `extra` draws outside the boxes. */
const icon = (boxes: Box[], extra = '', room: Box[] = []) => {
  const [x, y, w, h] = bounds([...boxes, ...room], S);
  const side = Math.max(w, h) + 4;
  const [ox, oy] = [x - (side - w) / 2, y - (side - h) / 2];
  const body = quads(boxes, S)
    .map((q) => `<path class="${q.face[0]}${q.box.accent ? ' a' : ''}" d="${q.d}"/>`)
    .join('');
  return `<svg class="m3-icon" viewBox="${ox.toFixed(1)} ${oy.toFixed(1)} ${side.toFixed(1)} ${side.toFixed(1)}" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><g stroke-width="0.7" stroke-linejoin="round">${body}${extra}</g></svg>`;
};

const ball = (at: [number, number, number], r: number) => {
  const [cx, cy] = project(at, S);
  return `<circle class="a" cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r}"/><circle class="shine" cx="${(cx - r * 0.35).toFixed(2)}" cy="${(cy - r * 0.35).toFixed(2)}" r="${(r * 0.28).toFixed(2)}"/>`;
};

export const ICONS: Record<string, string> = {
  // A block handing back a smaller one: the game and the element it returns.
  game: icon([
    { at: [0, 0, 0], size: [1.6, 1.6, 1.6] },
    { at: [2.1, 1.5, 0.3], size: [0.7, 0.7, 0.7], accent: true },
  ]),
  // A ball at rest on a slab.
  physics: icon([{ at: [0, 0, 0], size: [2.4, 0.35, 1.6] }], ball([1.2, 1.05, 0.8], 6.4), [{ at: [0.6, 0.35, 0.2], size: [1.2, 1.4, 1.2] }]),
  // A phone and a key cap.
  input: icon([
    { at: [0, 0, 0.9], size: [1.6, 0.18, 0.9] },
    { at: [0.1, 0.18, 0], size: [0.75, 0.35, 0.75], accent: true },
  ]),
  // Terrain in steps.
  terrain: icon([
    { at: [0, 0, 0], size: [1, 2, 1] },
    { at: [1, 0, 0], size: [1, 1.4, 1] },
    { at: [0, 0, 1], size: [1, 1, 1] },
    { at: [1, 0, 1], size: [1, 0.5, 1], accent: true },
  ]),
  // A screen panel with two bars standing on it.
  hud: icon([
    { at: [0, 0, 0], size: [2, 0.2, 1.4] },
    { at: [0.2, 0.2, 0.25], size: [1.4, 0.2, 0.25], accent: true },
    { at: [0.2, 0.2, 0.8], size: [0.9, 0.2, 0.25] },
  ]),
  // A small parcel and its band.
  package: icon([
    { at: [0, 0, 0], size: [1.5, 1, 1.5] },
    { at: [0.6, 1, 0], size: [0.3, 0.06, 1.5], accent: true },
  ]),
};
