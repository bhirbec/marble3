import { EXAMPLES, RENAMED } from '../.vitepress/theme/gallery/entries';

export default {
  paths: () => [
    ...EXAMPLES.map((e) => ({ params: { id: e.id, title: e.title, about: e.about } })),
    ...Object.entries(RENAMED).map(([id, to]) => ({ params: { id, movedTo: `/play/${to}` } })),
  ],
};
