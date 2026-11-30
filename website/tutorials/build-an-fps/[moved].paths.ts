// Chapters that were renamed when the tutorial grew to seven: their old URLs redirect.
export const MOVED: Record<string, string> = {
  '03-physics': '03-enemy',
  '04-hud': '04-shooting',
};

export default {
  paths: () => Object.entries(MOVED).map(([moved, to]) => ({ params: { moved, movedTo: `/tutorials/build-an-fps/${to}` } })),
};
