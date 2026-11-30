import { EXAMPLES, RENAMED } from '../.vitepress/theme/gallery/entries';

// The examples had a page each; those URLs now lead to their section of /examples/.
export default {
  paths: () => [
    ...EXAMPLES.map((e) => ({ params: { id: e.id, movedTo: `/examples/#${e.id}` } })),
    ...Object.entries(RENAMED).map(([id, to]) => ({ params: { id, movedTo: `/examples/#${to}` } })),
  ],
};
