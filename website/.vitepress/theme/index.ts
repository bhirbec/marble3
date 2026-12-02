import DefaultTheme from 'vitepress/theme';
import type { Theme } from 'vitepress';
import { h } from 'vue';

import { installAnalytics } from './analytics';
import BrandLogo from './art/BrandLogo.vue';
import ExampleStage from './gallery/ExampleStage.vue';
import PlayView from './gallery/PlayView.vue';
import HomeFeatures from './home/HomeFeatures.vue';
import HomeHero from './home/HomeHero.vue';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/site.css';
import './styles/home.css';
import './styles/home-prism.css';
import './styles/home-wireframe.css';
import './styles/home-riso.css';
import './styles/home-flat.css';
import './styles/home-arcade.css';

export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'nav-bar-title-before': () => h(BrandLogo),
      'home-hero-before': () => [h(HomeHero), h(HomeFeatures)],
    }),
  enhanceApp({ app, router }) {
    app.component('ExampleStage', ExampleStage);
    app.component('PlayView', PlayView);
    installAnalytics(router);
  },
} satisfies Theme;
