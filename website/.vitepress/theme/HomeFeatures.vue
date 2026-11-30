<script setup lang="ts">
import { useData } from 'vitepress';

import { ICONS } from './art/icons';

/* The homepage cards (frontmatter `cards`), each with its isometric object beside its title. */
type Card = { icon: string; title: string; details: string };
const { frontmatter } = useData();
</script>

<template>
  <section v-if="frontmatter.cards" class="wm-cards">
    <article v-for="card in frontmatter.cards as Card[]" :key="card.title" class="wm-card">
      <h2 class="wm-card-head">
        <span class="wm-card-icon" v-html="ICONS[card.icon]" />
        <span v-html="card.title" />
      </h2>
      <p v-html="card.details" />
    </article>
  </section>
</template>

<style scoped>
.wm-cards {
  display: grid;
  gap: 16px;
  max-width: calc(1152px + 128px);
  margin: 0 auto;
  padding: 8px 24px 32px;
  grid-template-columns: 1fr;
}
@media (min-width: 640px) {
  .wm-cards { grid-template-columns: repeat(2, 1fr); padding: 8px 48px 40px; }
}
@media (min-width: 960px) {
  .wm-cards { grid-template-columns: repeat(3, 1fr); padding: 8px 64px 48px; }
}
.wm-card {
  padding: 20px 22px 22px;
  border: var(--wm-border-width) solid var(--wm-card-border);
  border-radius: var(--wm-radius);
  background: var(--wm-panel);
  box-shadow: var(--wm-card-shadow);
  backdrop-filter: blur(var(--wm-panel-blur));
  -webkit-backdrop-filter: blur(var(--wm-panel-blur));
}
.wm-card-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0 0 10px;
  font-family: var(--wm-font-display);
  font-size: 17px;
  font-weight: var(--wm-display-weight);
  letter-spacing: var(--wm-display-tracking);
  line-height: 1.3;
  text-transform: var(--wm-display-case);
  color: var(--vp-c-text-1);
}
.wm-card-icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: var(--wm-radius-sm);
  background: var(--wm-icon-well);
}
.wm-card-icon :deep(svg) { width: 36px; height: 36px; }
.wm-card p {
  margin: 0;
  font-size: 14px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}
</style>
