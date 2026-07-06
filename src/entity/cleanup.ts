import { GraphicEntity } from './graphic';

/* A no-visual entity that runs a teardown fn when the world unmounts. The engine calls dispose() on
   every entity it holds, so `fps.add(new Cleanup(() => thing.dispose()))` is the standard way to free
   a resource that isn't itself a scene entity (a post-processing composer, an audio/voice handle, …). */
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
