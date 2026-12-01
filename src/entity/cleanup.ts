import { GraphicEntity } from './graphic';

/**
 * An invisible entity that runs a function, once, when it is removed or the world is torn down.
 * It is how to free something that is not itself an entity, such as a post-processing composer
 * or an audio handle: `fps.add(new Cleanup(() => composer.dispose()))`.
 */
export class Cleanup extends GraphicEntity {
  constructor(private fn: () => void) {
    super();
  }

  dispose(): void {
    if (this.disposed) return;
    this.fn();
    super.dispose();
  }
}
