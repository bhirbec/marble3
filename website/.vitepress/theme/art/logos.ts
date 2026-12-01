import type { ArtId } from './ids';

/* One mark per art direction, each its own idea of the name rather than one logo recoloured.
   Colours are the page's --m3-l* tokens (tokens.css), so a mark follows its style and light/dark;
   scripts/brand-assets.mjs writes the favicons from the same shapes with fixed colours. */

// An 8x8 sprite: 1 body, 2 highlight, 3 shade.
const SPRITE = ['00111100', '01221110', '12211113', '12111113', '11111133', '11111133', '01111330', '00133300'];
const pixels = SPRITE.flatMap((row, y) =>
  [...row].map((c, x) => (c === '0' ? '' : `<rect x="${2 + x * 3.5}" y="${2 + y * 3.5}" width="3.5" height="3.5" fill="var(--m3-l${c})"/>`)),
).join('');

export const MARKS: Record<ArtId, string> = {
  // A marble made of marble: a stone sphere with its veins.
  atelier:
    '<circle cx="16" cy="16" r="13" fill="var(--m3-l1)"/>' +
    '<g fill="none" stroke="var(--m3-l2)" stroke-linecap="round" clip-path="circle(13px at 16px 16px)">' +
    '<path d="M2 21C9 14 12 23 19 15s9-6 13-3" stroke-width="1.7"/><path d="M10 2c3 7-1 10 3 16s1 9-1 13" stroke-width="1"/><path d="M19 15c3 4 5 7 10 9" stroke-width="0.9"/></g>' +
    '<circle cx="16" cy="16" r="13" fill="none" stroke="var(--m3-l3)" stroke-width="1.3"/>',

  // A glass marble as a prism: one ray in, three out.
  prism:
    '<g fill="none" stroke-linecap="round" stroke-width="1.7">' +
    '<path d="M1 16h6.5" stroke="var(--m3-l4)"/><path d="M24 13.6 31 8.5" stroke="var(--m3-l1)"/><path d="M24.5 16H31" stroke="var(--m3-l2)"/><path d="M24 18.4 31 23.5" stroke="var(--m3-l3)"/>' +
    '<circle cx="15.5" cy="16" r="8.6" stroke="var(--m3-l4)"/><path d="M10.6 12.2a6.2 6.2 0 0 1 4.4-2.3" stroke="var(--m3-l4)" stroke-width="1.2" opacity="0.6"/></g>',

  // The sphere a debugger draws: three great circles.
  wireframe:
    '<g fill="none" stroke="var(--m3-l1)" stroke-width="1.5"><circle cx="16" cy="16" r="12.5"/><ellipse cx="16" cy="16" rx="12.5" ry="4.7"/><ellipse cx="16" cy="16" rx="4.7" ry="12.5"/></g>' +
    '<circle cx="16" cy="16" r="1.5" fill="var(--m3-l2)"/>',

  // Three inks, overprinted.
  riso:
    '<g style="mix-blend-mode:var(--m3-l-blend, multiply)"><circle cx="11.6" cy="12" r="8.6" fill="var(--m3-l1)"/></g>' +
    '<g style="mix-blend-mode:var(--m3-l-blend, multiply)"><circle cx="20.4" cy="12" r="8.6" fill="var(--m3-l2)"/></g>' +
    '<g style="mix-blend-mode:var(--m3-l-blend, multiply)"><circle cx="16" cy="19.8" r="8.6" fill="var(--m3-l3)"/></g>',

  // A marble at the top of three steps.
  flat: '<path d="M3 29V13h9v5h9v5h8v6z" fill="var(--m3-l1)"/><circle cx="7.5" cy="8.3" r="4.7" fill="var(--m3-l2)"/>',

  // A sprite.
  arcade: `<g shape-rendering="crispEdges">${pixels}</g>`,
};

export const LOGOS = Object.fromEntries(
  Object.entries(MARKS).map(([id, body]) => [id, `<svg class="m3-logo" viewBox="0 0 32 32" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${body}</svg>`]),
) as Record<ArtId, string>;
