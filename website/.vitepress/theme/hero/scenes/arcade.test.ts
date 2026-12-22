import { afterAll, expect, it } from 'vitest';

import { Quarry } from '../../../../demos/asteroid-mining/quarry';
import { CENTRE } from '../../../../demos/asteroid-mining/seed';
import { level } from './arcade';

const quarry = new Quarry();
quarry.generate();
afterAll(() => quarry.dispose());

it('gives the backdrop camera a ground with no steps to clear', () => {
  // Lines out from the robot, as the camera's clearance samples them, a hundredth of a unit at a time:
  // the block tops step a whole unit, the levelled ground never more than its slope allows.
  let worst = 0;
  let stepped = 0;
  for (let a = 0; a < Math.PI * 2; a += 0.05) {
    let last = level(quarry, CENTRE, CENTRE);
    let block = quarry.ground(CENTRE, CENTRE);
    for (let d = 0.01; d < 45; d += 0.01) {
      const [x, z] = [CENTRE + Math.cos(a) * d, CENTRE + Math.sin(a) * d];
      const h = level(quarry, x, z);
      worst = Math.max(worst, Math.abs(h - last));
      if (quarry.ground(x, z) !== block) stepped++;
      [last, block] = [h, quarry.ground(x, z)];
    }
  }
  expect(stepped).toBeGreaterThan(1000);
  expect(worst).toBeLessThan(0.1);
});
