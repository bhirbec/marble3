/* Which live scenes may draw. A page can hold several examples; only the first few that are on
   screen run (one on phones), the rest keep their last frame. A fullscreen stage runs alone. */

export type Runner = {
  /** A page backdrop: runs outside the slots, and stops only for a full-screen stage. */
  backdrop?: boolean;
  /** On screen, not paused by the reader, not a reduced-motion still. */
  wants(): boolean;
  full(): boolean;
  setActive(active: boolean): void;
};

const runners: Runner[] = [];
const coarse = () => matchMedia('(pointer: coarse)').matches;

export const rebalance = () => {
  if (typeof document === 'undefined') return;
  const hidden = document.visibilityState === 'hidden';
  const full = runners.find((r) => r.full());
  let slots = coarse() ? 1 : 2;
  for (const r of runners) {
    const run = !hidden && (full ? r === full : r.wants() && (r.backdrop || slots > 0));
    if (run && !full && !r.backdrop) slots--;
    r.setActive(run);
  }
};

export const enlist = (runner: Runner) => {
  runners.push(runner);
  rebalance();
  return () => {
    runners.splice(runners.indexOf(runner), 1);
    rebalance();
  };
};

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', rebalance);

/* The engine's loading screen hooks THREE.DefaultLoadingManager globally and restores the previous
   handlers when it lifts, so two worlds booting at once can strand one under its cover for its
   30 s timeout. Worlds therefore boot one at a time, each waiting until its cover is gone. */
let queue: Promise<unknown> = Promise.resolve();
export const oneAtATime = <T>(boot: () => Promise<T>): Promise<T> => {
  const next = queue.then(boot, boot);
  queue = next.catch(() => {});
  return next;
};
