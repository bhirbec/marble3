import * as THREE from 'three';

import { Game } from 'wasmotion';
import { defaultLights } from 'wasmotion/lights';
import { stageBackdrop } from 'wasmotion/backdrop';

import type { MountExample } from '../example';

/* The board-game recipe: a Game looked at from above, a stage backdrop, and the slot-based
   HUD driving score, hints, and a dialog — no physics involved. */
export const mount: MountExample = () => {
  const game = new Game();
  game.renderer.setClearColor(0x10131f);
  game.scene.background = stageBackdrop('#233047', '#0b0f1c', 'rgba(255,255,255,0.05)');
  game.scene.add(defaultLights({ shadowExtent: 20, shadowNormalBias: 0 }));

  // An 8×8 checkerboard of extruded tiles.
  const board = new THREE.Group();
  const light = new THREE.MeshLambertMaterial({ color: 0xd8c9a3 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x4b3f2f });
  for (let x = 0; x < 8; x++) {
    for (let z = 0; z < 8; z++) {
      const tile = new THREE.Mesh(new THREE.BoxGeometry(1, 0.2, 1), (x + z) % 2 ? dark : light);
      tile.position.set(x - 3.5, 0, z - 3.5);
      tile.receiveShadow = true;
      board.add(tile);
    }
  }
  game.scene.add(board);

  // A few pieces to look at.
  const piece = new THREE.MeshStandardMaterial({ color: 0xcc4444, roughness: 0.4 });
  [[-2.5, -2.5], [0.5, 1.5], [2.5, -0.5]].forEach(([x, z]) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.5, 24), piece);
    p.position.set(x, 0.35, z);
    p.castShadow = true;
    board.add(p);
  });

  let score = 0;
  game.hud.text('score', 'Score: 0', 'top');
  game.hud.hint('click +1 to score');
  game.hud.button('plus', '+1', () => {
    score += 1;
    game.hud.text('score', `Score: ${score}`, 'top');
    game.hud.hint('');
    if (score === 5) game.hud.dialog({ title: 'You win', lines: ['Five points — the demo is complete.'], onClose: () => game.hud.dialog(null) });
  }, 'below-center');
  // A share of the box, not of the window: the stage may be a card on the page.
  game.hud.root.style.setProperty('--hud-gap', '32%');

  game.onFrame = (delta) => { board.rotation.y += delta * 0.1; };

  const element = game.start(0, 12, 0.001);
  return { game, element, camera: game.camera };
};
