import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Collectible, type PickupMode } from '../../src/collectible';
import type { Player } from '../../src/player';
import { createWorld, type World } from './world';

let w: World;
let player: Player;
let onCollect: ReturnType<typeof vi.fn>;
beforeEach(() => {
  w = createWorld();
  player = { position: new THREE.Vector3(10, 0, 0) } as unknown as Player;
  onCollect = vi.fn();
});
afterEach(() => w.dispose());

/** A gem at the origin, wired to the player standing 10 m away. */
const gem = (pickup: PickupMode) => {
  const item = w.add(new Collectible({ item: 'gem', pickup }));
  item.enablePickup(w.engine, player, onCollect);
  return item;
};

describe('Collectible', () => {
  it('walk: collected when the player comes within reach, then gone from the world', () => {
    const item = gem('walk');
    w.step();
    expect(onCollect).not.toHaveBeenCalled();
    player.position.set(1.5, 0, 0);
    w.step();
    expect(onCollect).toHaveBeenCalledExactlyOnceWith(item, player);
    expect(w.engine.entities[item.id]).toBeUndefined();
  });

  it('walk: reach widens the pickup for a wide player', () => {
    const item = w.add(new Collectible({ item: 'gem', pickup: 'walk', reach: 4 }));
    item.enablePickup(w.engine, player, onCollect);
    player.position.set(4.3, 0, 0);
    w.step();
    expect(onCollect).toHaveBeenCalledOnce();
  });

  it('look: walking into it does nothing; selecting it with the cursor collects it once', () => {
    const item = gem('look');
    player.position.set(0, 0, 0);
    w.step();
    expect(onCollect).not.toHaveBeenCalled();
    item.onCursorSelect();
    item.onCursorSelect();
    expect(onCollect).toHaveBeenCalledOnce();
  });

  it('only the modes with a look pickup are focusable by the cursor', () => {
    expect(gem('walk').interactRange).toBeUndefined();
    expect(gem('look').interactRange).toBe(4);
    expect(gem('both').interactRange).toBe(4);
  });

  it('is inert until enablePickup() gives it a player', () => {
    const item = w.add(new Collectible({ item: 'gem' }));
    w.step();
    item.onCursorSelect();
    expect(w.engine.entities[item.id]).toBe(item);
  });
});
