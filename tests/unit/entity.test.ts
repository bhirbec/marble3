import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CharacterEntity, GraphicEntity, StaticMesh } from '../../src/entity';
import { Box } from '../../src/object';
import { computeClosestCollision } from '../../src/physics';
import { createWorld, type World } from './world';

const down = (w: World, x: number, z: number) =>
  computeClosestCollision(w.world, new THREE.Vector3(x, 20, z), new THREE.Vector3(x, -20, z));

let w: World;
beforeEach(() => { w = createWorld(); });
afterEach(() => w.dispose());

describe('GraphicEntity.dispose', () => {
  it('leaves the scene and frees its geometry once, but not materials others may share', () => {
    const geometry = new THREE.BoxGeometry();
    const material = new THREE.MeshBasicMaterial();
    const freedGeometry = vi.spyOn(geometry, 'dispose');
    const freedMaterial = vi.spyOn(material, 'dispose');
    const entity = new GraphicEntity();
    entity.three.add(new THREE.Mesh(geometry, material));
    new THREE.Scene().add(entity.three);

    entity.dispose();
    entity.dispose();
    expect(entity.three.parent).toBeNull();
    expect(freedGeometry).toHaveBeenCalledOnce();
    expect(freedMaterial).not.toHaveBeenCalled();
  });
});

describe('PhysicEntity', () => {
  it('position places the body and the mesh together', () => {
    const box = new Box({ mass: 0 });
    box.position = new THREE.Vector3(4, 2, -3);
    w.add(box);
    expect(box.position.toArray()).toEqual([4, 2, -3]);
    expect(box.three.position.toArray()).toEqual([4, 2, -3]);
    expect(down(w, 4, -3)).toMatchObject({ entityId: box.id, position: { y: 2.5 } });
  });

  it('update() carries a dynamic body to its mesh and leaves a static one where it was put', () => {
    const crate = new Box({ mass: 1 });
    crate.position = new THREE.Vector3(0, 5, 0);
    const shelf = new Box({ mass: 0 });
    shelf.position = new THREE.Vector3(10, 5, 0);
    w.add(crate);
    w.add(shelf);
    w.step(30);
    expect(crate.three.position.y).toBeLessThan(4.5);
    expect(crate.three.position.y).toBeCloseTo(crate.position.y, 5);
    expect(shelf.three.position.y).toBe(5);
  });
});

describe('CharacterEntity', () => {
  it('position teleports: the body arrives with no velocity left', () => {
    const character = new CharacterEntity();
    character.position = new THREE.Vector3(0, 50, 0);
    w.add(character);
    w.step(30);
    expect(character.body.getLinearVelocity().y()).toBeLessThan(-1);
    character.position = new THREE.Vector3(3, 50, 0);
    expect(character.body.getLinearVelocity().y()).toBe(0);
    expect(character.position.x).toBe(3);
  });
});

describe('StaticMesh', () => {
  const slab = (y: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2));
    mesh.position.y = y;
    return mesh;
  };

  it('collides with the triangles of the object it is built from, where that object stands', () => {
    const floor = w.add(new StaticMesh(slab(2)));
    expect(floor.triangles).toBe(2);
    const hit = down(w, 1, 1)!;
    expect(hit.position.y).toBeCloseTo(2, 3);
    expect(hit.entityId).toBe(floor.id);
    expect(down(w, 8, 8)).toBeNull();
  });

  it('stores a geometry placed several times once', () => {
    const geometry = new THREE.BoxGeometry();
    const root = new THREE.Group();
    for (const x of [0, 5, 10]) root.add(new THREE.Mesh(geometry).translateX(x));
    const pillars = w.add(new StaticMesh(root));
    expect(pillars.triangles).toBe(36);
    expect(pillars.storedTriangles).toBe(12);
    expect(down(w, 10, 0)!.position.y).toBeCloseTo(0.5, 3);
  });

  it('bakes scale into the collision, so a scaled copy is stored on its own', () => {
    const geometry = new THREE.BoxGeometry();
    const big = new THREE.Mesh(geometry).translateX(10);
    big.scale.setScalar(4);
    const boxes = w.add(new StaticMesh(new THREE.Group().add(new THREE.Mesh(geometry), big)));
    expect(boxes.storedTriangles).toBe(24);
    expect(down(w, 10, 0)!.position.y).toBeCloseTo(2, 3);
  });

  it('draws the visual when one is given and collides with the proxy', () => {
    const visual = new THREE.Group();
    const split = w.add(new StaticMesh(slab(0), visual));
    expect(split.three.children).toEqual([visual]);
    expect(down(w, 1, 1)).not.toBeNull();
  });
});
