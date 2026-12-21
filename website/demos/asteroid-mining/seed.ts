/* The SEED film's own world (youtube/examples/marble3story/seed): the asteroid, the robot, its
   heart, the voxel look, the sky and the grade, imported as they are rather than copied. */
export { Asteroid, CENTRE, WIDTH } from '../../../youtube/examples/marble3story/seed/scene/src/world/asteroid';
export { Core } from '../../../youtube/examples/marble3story/seed/scene/src/world/capsule';
export { Look } from '../../../youtube/examples/marble3story/seed/scene/src/world/look';
export { clamp, hash3, lerp, smooth } from '../../../youtube/examples/marble3story/seed/scene/src/world/math';
export { CORE_AT, CYAN_TRIM, MUZZLE_AT, PARTS, PINK_TRIM, REST, Robot, V, type Pose } from '../../../youtube/examples/marble3story/seed/scene/src/world/robot';
export { Sky } from '../../../youtube/examples/marble3story/seed/scene/src/world/sky';
export { TINTS } from '../../../youtube/examples/marble3story/seed/scene/src/world/swarm';
export { CYAN, GOLD, PINK, cube, voxelAttributes, voxelMaterial } from '../../../youtube/examples/marble3story/seed/scene/src/world/voxels';

/** The direction the robot faces in the film, radians from +x towards +z (episode.ts, FACE). */
export const FACE = -1.42;
