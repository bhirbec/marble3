import DefaultTheme from 'vitepress/theme';
import type { Theme } from 'vitepress';
import { h } from 'vue';

import ArtPicker from './art/ArtPicker.vue';
import BrandLogo from './art/BrandLogo.vue';
import ExampleGallery from './gallery/ExampleGallery.vue';
import ExampleStage from './gallery/ExampleStage.vue';
import PlayView from './gallery/PlayView.vue';
import HomeFeatures from './HomeFeatures.vue';
import HomeUniverse from './universe/HomeUniverse.vue';
import './custom.css';

export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'nav-bar-title-before': () => h(BrandLogo),
      'nav-bar-content-after': () => h(ArtPicker),
      'nav-screen-content-after': () => h(ArtPicker, { screen: true }),
      'home-hero-before': () => h(HomeUniverse),
      'home-features-before': () => h(HomeFeatures),
    }),
  enhanceApp({ app }) {
    app.component('ExampleStage', ExampleStage);
    app.component('ExampleGallery', ExampleGallery);
    app.component('PlayView', PlayView);
  },
} satisfies Theme;
