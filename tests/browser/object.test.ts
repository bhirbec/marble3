import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import * as bullet from '../../src/bullet';

import { Box, Icosahedron, Sphere, convexHullShape } from '../../src/object';
import type { EntityShape } from '../../src/entity';

describe('primitive physics bodies', () => {
  it('Box builds matching visual and collision dimensions', () => {
    const box = new Box({ width: 2, height: 3, depth: 4, mass: 0 });
    const geo = (box.three.children[0] as THREE.Mesh).geometry as THREE.BoxGeometry;
    expect(geo.parameters.width).toBe(2);
    expect(geo.parameters.height).toBe(3);
    expect(geo.parameters.depth).toBe(4);
    expect(box.mass).toBe(0);
    box.dispose();
  });

  it('Sphere defaults to radius 1 and mass 1', () => {
    const sphere = new Sphere();
    const geo = (sphere.three.children[0] as THREE.Mesh).geometry as THREE.SphereGeometry;
    expect(geo.parameters.radius).toBe(1);
    expect(sphere.mass).toBe(1);
    sphere.dispose();
  });

  it('tags its collision shape with the entity id, for raycast/collision resolution', () => {
    const box = new Box();
    // Read through the body like the raycast/collision paths do: the bindings' wrapper cache is
    // per-class, so the id lives on the btCollisionShape view of the shape.
    expect((box.body.getCollisionShape() as EntityShape).getEntityId()).toBe(box.id);
    box.dispose();
  });

  it('every entity gets a unique id', () => {
    const a = new Box();
    const b = new Box();
    expect(a.id).not.toBe(b.id);
    a.dispose();
    b.dispose();
  });

  it('Icosahedron collides via a convex hull, not a sphere proxy', () => {
    const ico = new Icosahedron({ radius: 2 });
    expect(ico.shape).toBeInstanceOf(bullet.btConvexHullShape);
    ico.dispose();
  });
});

describe('convexHullShape', () => {
  it('builds a convex hull shape from a geometry', () => {
    const geometry = new THREE.IcosahedronGeometry(1, 0);
    const hull = convexHullShape(geometry);
    expect(hull).toBeInstanceOf(bullet.btConvexHullShape);
  });
});
