import type { Player } from './player';
import type { LookAtCursor } from './cursor';

/**
 * Takes control away from the player while modal UI is up: stops look and movement, releases
 * pointer lock and, given a cursor, turns it off. Pair it with `restoreInput`.
 */
export function suspendInput(player: Player, cursor?: LookAtCursor): void {
  player.inputController.enabled = false;
  if (document.pointerLockElement) document.exitPointerLock();
  cursor?.setActive(false);
}

/** Gives control back after `suspendInput`. The pointer is not locked again until the player asks. */
export function restoreInput(player: Player, cursor?: LookAtCursor): void {
  player.inputController.enabled = true;
  cursor?.setActive(true);
}
