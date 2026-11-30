/* Isometric boxes drawn as SVG paths, for the logos and the feature icons. A box sits at [x, y, z]
   with y up; the viewer looks down the (-1, -1, -1) diagonal, so each box shows its top, its +z
   face (left on screen) and its +x face (right), and boxes are painted far to near. */

export type Vec = [number, number, number];
export type Face = 'top' | 'left' | 'right';
export type Box = { at: Vec; size?: Vec; accent?: boolean };

/** Seven cubes, a 2×2×2 block missing its near top corner, and that eighth cube lifting away: the
    old hero's cube cluster, set in motion. */
export const CLUSTER: Box[] = [
  ...([[0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1], [0, 1, 0], [1, 1, 0], [0, 1, 1]] as Vec[]).map((at) => ({ at })),
  { at: [1.9, 2.6, 0.2], size: [0.62, 0.62, 0.62], accent: true },
];

const C = Math.cos(Math.PI / 6);

export const project = ([x, y, z]: Vec, s: number): [number, number] => [(x - z) * C * s, ((x + z) * 0.5 - y) * s];

const corners: Record<Face, Vec[]> = {
  top: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]],
  left: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  right: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
};

export type Quad = { face: Face; box: Box; d: string };

const point = (b: Box, [dx, dy, dz]: Vec, s: number) => {
  const [w, h, d] = b.size ?? [1, 1, 1];
  return project([b.at[0] + dx * w, b.at[1] + dy * h, b.at[2] + dz * d], s);
};

const depth = (b: Box) => {
  const [w, h, d] = b.size ?? [1, 1, 1];
  return b.at[0] + w / 2 + b.at[1] + h / 2 + b.at[2] + d / 2;
};

/** Every visible face of `boxes`, in paint order, as path data at scale `s`. */
export const quads = (boxes: Box[], s: number): Quad[] =>
  [...boxes]
    .sort((a, b) => depth(a) - depth(b))
    .flatMap((box) =>
      (['left', 'right', 'top'] as Face[]).map((face) => {
        const pts = corners[face].map((c) => point(box, c, s));
        return { face, box, d: `M${pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z` };
      }),
    );

/** The screen box of `boxes` at scale `s`: [minX, minY, width, height]. */
export const bounds = (boxes: Box[], s: number): [number, number, number, number] => {
  const pts = boxes.flatMap((b) => [0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z) => point(b, [x, y, z], s)))));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0];
};
