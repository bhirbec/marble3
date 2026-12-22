import * as THREE from 'three';
import type { FPS } from 'marble3';

import { RobotFigure } from './figure';
import { Quarry } from './quarry';
import { CENTRE, FACE, Look } from './seed';
import { Sky } from './sky';

/* The SEED world as the film left it after "Landfall": the asteroid, the Milky Way arched over it,
   the low sun and the film's grade, the robot standing where it was built. The mining game and the
   homepage's backdrop both start from here. */

/** What a world is drawn into: an engine, or anything with a renderer and a scene. */
export type Host = Pick<FPS, 'renderer' | 'scene'> & Partial<Pick<FPS, 'renderFrame' | 'onResizeHook'>>;

export type SeedWorld = {
  quarry: Quarry;
  figure: RobotFigure;
  sky: Sky;
  look: Look;
  /** The landing floor's middle, at ground level. */
  site: THREE.Vector3;
  /** The way the robot faces, level. */
  forward: THREE.Vector3;
  /** Draws the frame through the film's grade. */
  render(): void;
  resize(width: number, height: number): void;
  dispose(): void;
};

/**
 * `samples` multisamples the grade's targets. The film's 4 at 1.5 device pixels took an Apple M1
 * 50 ms a frame (1512 × 945 window); 2 take 17, as do 4 at 1 device pixel.
 */
export function buildWorld(host: Host, camera: THREE.PerspectiveCamera, { shadowSize = 2048, samples = 2 } = {}): SeedWorld {
  const sky = new Sky();
  sky.arch(FACE + Math.PI + 0.54, 0.4, -0.3);
  host.scene.environment = sky.cube;
  host.scene.environmentIntensity = 0.5;

  const look = new Look(host as FPS, camera, [sky.three], samples);
  look.sun.shadow.mapSize.set(shadowSize, shadowSize);
  // Look's own resize, kept before anyone wraps the hook it set.
  const resize = host.onResizeHook!;
  const quarry = new Quarry();
  quarry.generate();

  const forward = new THREE.Vector3(Math.cos(FACE), 0, Math.sin(FACE));
  const site = new THREE.Vector3(CENTRE, quarry.heightMap[CENTRE][CENTRE], CENTRE);
  const figure = new RobotFigure();
  figure.robot.base.copy(site).addScaledVector(forward, -2.1);
  figure.pose.yaw = Math.atan2(forward.x, forward.z);
  figure.idle(0, true);
  host.scene.add(figure.mesh, figure.core.three);
  look.setShadow(site.x, site.y, site.z, 40);

  return {
    quarry,
    figure,
    sky,
    look,
    site,
    forward,
    render: () => host.renderFrame?.(host.scene, camera),
    resize,
    dispose() {
      figure.dispose();
      host.scene.remove(figure.mesh, figure.core.three);
    },
  };
}
