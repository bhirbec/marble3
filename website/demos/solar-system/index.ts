import * as THREE from 'three';

import { FPS } from 'wasmotion';
import { btStaticPlaneShape, btVector3, destroy } from 'wasmotion/bullet';
import { LookAtCursor } from 'wasmotion/cursor';
import { PhysicEntity } from 'wasmotion/entity';
import { defaultLights } from 'wasmotion/lights';

import { playerAtCamera, type MountExample } from '../example';
import { BODIES, SPACECRAFT, WORLD, type Body, type Spacecraft } from './bodies';
import { InfoCard, type CardContent } from './info-card';
import { Planet } from './planet';
import { loadSpacecraft } from './prop';

/* Maomi's walkable Solar System (app/src/games/space at bhirbec/maomi 00482fb), standalone: the Sun
   and the planets orbit on yellow rings under the Milky Way, a satellite circles Earth and Voyager 1
   drifts past Neptune's side of the sky. Walk out to any of them, aim and click for its facts.
   Maomi's ⌂ gate, world menu and "Land and explore" links into its other worlds are left out. */

const sky = import.meta.glob<string>('./assets/milkyway/*.webp', { eager: true, query: '?url', import: 'default' });
const milkyWay = () => {
  const faces = ['left', 'right', 'up', 'down', 'front', 'back'].map((f) => sky[`./assets/milkyway/${f}.webp`]);
  const cube = new THREE.CubeTextureLoader().load(faces);
  cube.colorSpace = THREE.SRGBColorSpace;
  return cube;
};

// A yellow circle at the planet's height, centred on the Sun.
const orbitRing = (radius: number) =>
  new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 160 }, (_, i) => new THREE.Vector3(Math.cos((i / 160) * Math.PI * 2) * radius, 0, Math.sin((i / 160) * Math.PI * 2) * radius)),
    ),
    new THREE.LineBasicMaterial({ color: 0xffff00, transparent: true, opacity: 0.5 }),
  );

export const mount: MountExample = () => {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, WORLD.far);
  const fps = new FPS();
  const background = milkyWay();
  fps.scene.background = background;
  fps.scene.add(defaultLights());
  const sun = new THREE.PointLight(WORLD.sunLight.color, WORLD.sunLight.intensity, 0, 0); // no falloff
  fps.scene.add(sun);

  // A collision plane through the Sun's middle to walk on, with nothing drawn: the sky shows through.
  const up = new btVector3(0, 1, 0);
  const floor = new PhysicEntity({ mass: 0, shape: new btStaticPlaneShape(up, 0) });
  destroy(up);
  fps.add(floor);

  // Set when someone plays: the card needs the player and the cursor to suspend and restore.
  let card: InfoCard | undefined;
  const show = (c: CardContent) => card?.show(c);
  const planetCard = (b: Body) => show({ title: b.name, kind: b.kind, accent: b.color, blurb: b.blurb, facts: b.facts });
  const craftCard = (s: Spacecraft) => show({ title: s.name, kind: s.kind, accent: '#8fd6ff', blurb: s.blurb, facts: s.facts });

  // A moon circles its planet's live position, so only Sun-centred orbits get a ring.
  const rings: THREE.LineLoop[] = [];
  const planets = new Map<string, Planet>();
  BODIES.forEach((body, i) => {
    const parent = body.orbits ? planets.get(body.orbits) : undefined;
    if (body.distance > 0 && !parent) {
      const ring = orbitRing(body.distance);
      rings.push(ring);
      floor.three.add(ring);
    }
    const planet = new Planet(body, camera, planetCard, i * 0.7, parent ? () => parent.three.position : undefined);
    planets.set(body.name, planet);
    fps.add(planet);
  });

  let gone = false;
  for (const info of SPACECRAFT) {
    void loadSpacecraft(info, camera, craftCard).then((prop) => {
      if (gone) { prop.dispose(); return; }
      const parent = info.orbits ? planets.get(info.orbits) : undefined;
      if (parent) prop.orbitCenter = () => parent.three.position;
      else if (info.at) prop.position = new THREE.Vector3(...info.at);
      fps.add(prop);
    });
  }

  const element = fps.start({ camera });
  const [sx, sy, sz] = WORLD.spawn;

  return {
    game: fps,
    element,
    camera,
    tour(seconds) {
      // Drift about the spawn, looking in at the Sun and the inner planets.
      const s = seconds * 0.06;
      camera.position.set(sx + Math.sin(s) * 10, sy + 1.5 + Math.sin(s * 1.3), sz + 6 + Math.cos(s * 0.7) * 4);
      camera.lookAt(Math.sin(s * 0.5) * 8, 0, 0);
    },
    play: playerAtCamera(fps, camera, { walkSpeed: WORLD.walkSpeed }, (player) => {
      const cursor = new LookAtCursor(player);
      fps.add(cursor);
      card = new InfoCard(element, player, cursor);
      fps.add(card);
      return () => {
        fps.remove(card!);
        card = undefined;
        fps.remove(cursor);
      };
    }),
    dispose() {
      gone = true;
      background.dispose();
      for (const r of rings) {
        r.geometry.dispose();
        (r.material as THREE.Material).dispose();
      }
    },
  };
};
