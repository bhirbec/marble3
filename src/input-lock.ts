import type { Player } from './player';
import type { LookAtCursor } from './cursor';

/* Suspend / restore player control for modal UI (info dialogs, a focused lesson): stop look+move,
   release pointer lock, and hide the crosshair — then put it all back. Pair the two calls. Kept as
   free functions (not a base class) so non-entity callers like a lesson controller can use them too. */

export function suspendInput(player: Player, cursor?: LookAtCursor): void {
  player.inputController.enabled = false;
  if (document.pointerLockElement) document.exitPointerLock();
  cursor?.setActive(false);
}

export function restoreInput(player: Player, cursor?: LookAtCursor): void {
  player.inputController.enabled = true;
  cursor?.setActive(true);
}
