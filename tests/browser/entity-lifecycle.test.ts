import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { FPS, disposeGame } from '../../src/index';
import { Box } from '../../src/object';
import { GraphicEntity } from '../../src/entity';

/* Port of maomi's e2e engine-lifecycle spec: rigid-body and entity accounting across
   add / remove / disposeGame, counted by wrapping the world's add/removeRigidBody
   (bullet-ts exposes no body count). */

const instrument = (fps: FPS) => {
  const counts = { live: 0 };
  const add = fps.world.addRigidBody.bind(fps.world);
  const remove = fps.world.removeRigidBody.bind(fps.world);
  fps.world.addRigidBody = (b) => { counts.live++; return add(b); };
  fps.world.removeRigidBody = (b) => { counts.live--; return remove(b); };
  return counts;
};

describe('FPS entity lifecycle', () => {
  it('physic entities return the engine to its starting counts after remove; dispose clears stragglers', () => {
    const fps = new FPS();
    const counts = instrument(fps);
    const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
    const el = fps.start({ camera });
    document.body.appendChild(el);

    const boxes = [new Box(), new Box(), new Box()];
    boxes.forEach((b) => fps.add(b));
    expect(counts.live).toBe(3);
    expect(Object.keys(fps.entities).length).toBe(3);

    fps.remove(boxes[0]);
    expect(counts.live).toBe(2);
    expect(Object.keys(fps.entities).length).toBe(2);

    disposeGame(el); // the two stragglers go with the world
    expect(counts.live).toBe(0);
    expect(Object.keys(fps.entities).length).toBe(0);
    el.remove();
  });

  it('graphic entities change only the entity count, not the physics count', () => {
    const fps = new FPS();
    const counts = instrument(fps);
    const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
    const el = fps.start({ camera });
    document.body.appendChild(el);

    const g = new GraphicEntity();
    fps.add(g);
    expect(counts.live).toBe(0);
    expect(Object.keys(fps.entities).length).toBe(1);

    fps.remove(g);
    expect(Object.keys(fps.entities).length).toBe(0);
    disposeGame(el);
    el.remove();
  });

  it('update() ticks every entity with the frame delta and the engine', () => {
    const fps = new FPS();
    const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
    const el = fps.start({ camera });
    document.body.appendChild(el);

    const seen: Array<[number, FPS]> = [];
    class Probe extends GraphicEntity {
      update(delta: number = 0, engine?: FPS) { seen.push([delta, engine!]); }
    }
    fps.add(new Probe());
    fps.update(1 / 60);
    expect(seen).toEqual([[1 / 60, fps]]);
    disposeGame(el);
    el.remove();
  });
});
