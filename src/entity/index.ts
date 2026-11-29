// Barrel for the entity module so `engine/entity` keeps resolving here after the split into
// graphic.tsx / physic.tsx / character.tsx (+ character-controller.tsx).
export { GraphicEntity } from './graphic';
export { PhysicEntity } from './physic';
export { CharacterEntity } from './character';
export { StaticMesh } from './static-mesh';
export type { StaticMeshOptions } from './static-mesh';
export { Cleanup } from './cleanup';
export type { EntityShape, PhysicEntityOptions, PhysicsRegistrable } from './physic';
export type { CharacterEntityOptions } from './character';
