/* How the homepage's backdrop keeps an even rhythm (scenes/arcade.ts): which display frames it
   draws, and how its camera follows the pointer. */

/**
 * Says, for each display frame, whether to draw, and the seconds since the last draw if so.
 * Frames closer together than 1/`maxRate` are skipped; `halve` draws every other one besides.
 */
export const pacer = (maxRate: number, halve: boolean) => {
  let wait = 0;
  let ticks = 0;
  return (dt: number): number | null => {
    wait += dt;
    if (wait < 1 / maxRate || (halve && ++ticks % 2)) return null;
    const elapsed = wait;
    wait = 0;
    return elapsed;
  };
};

/** Eases `value` towards `target` over `dt` seconds, most of the way in `ease` seconds. */
export const follow = (value: number, target: number, dt: number, ease: number) => value + (target - value) * (1 - Math.exp(-dt / ease));
