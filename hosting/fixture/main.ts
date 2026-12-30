// A real Marble3 game for the hosting checks: the site's crate field, alone on a page, playable.
import { mount } from '../../website/demos/crate-field';

const world = mount({ still: false });
document.body.appendChild(world.element);
world.play?.();
