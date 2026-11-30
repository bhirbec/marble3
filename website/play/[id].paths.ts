import { EXAMPLES } from '../.vitepress/theme/gallery/entries';

export default {
  paths: () => EXAMPLES.map((e) => ({ params: { id: e.id, title: e.title } })),
};
