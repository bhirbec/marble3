// Barrel for the player module so `engine/player` keeps resolving here after the split into
// player.ts / desktop-controller.ts / mobile-controller.ts.
export { Player, TOUCH_ENABLED } from './player';
export type { PlayerInput, PlayerOptions } from './player';
