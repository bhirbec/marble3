<script setup lang="ts">
import { useData } from 'vitepress';

import { ICONS } from './art/icons';

/* The homepage cards (frontmatter `cards`), each with its isometric object beside its title. */
type Card = { icon: string; title: string; details: string };
const { frontmatter } = useData();
</script>

<template>
  <section v-if="frontmatter.cards" class="m3-cards">
    <article v-for="card in frontmatter.cards as Card[]" :key="card.title" class="m3-card">
      <h2 class="m3-card-head">
        <span class="m3-card-icon" v-html="ICONS[card.icon]" />
        <span v-html="card.title" />
      </h2>
      <p v-html="card.details" />
    </article>
  </section>
</template>

<style scoped>
.m3-cards {
  display: grid;
  gap: 16px;
  max-width: calc(1152px + 128px);
  margin: 0 auto;
  padding: 8px 24px 32px;
  grid-template-columns: 1fr;
}
@media (min-width: 640px) {
  .m3-cards { grid-template-columns: repeat(2, 1fr); padding: 8px 48px 40px; }
}
@media (min-width: 960px) {
  .m3-cards { grid-template-columns: repeat(3, 1fr); padding: 8px 64px 48px; }
}
.m3-card {
  padding: 20px 22px 22px;
  border: var(--m3-border-width) solid var(--m3-card-border);
  border-radius: var(--m3-radius);
  background: var(--m3-panel);
  box-shadow: var(--m3-card-shadow);
  backdrop-filter: blur(var(--m3-panel-blur));
  -webkit-backdrop-filter: blur(var(--m3-panel-blur));
}
.m3-card-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0 0 10px;
  font-family: var(--m3-font-display);
  font-size: 17px;
  font-weight: var(--m3-display-weight);
  letter-spacing: var(--m3-display-tracking);
  line-height: 1.3;
  text-transform: var(--m3-display-case);
  color: var(--vp-c-text-1);
}
.m3-card-icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: var(--m3-radius-sm);
  background: var(--m3-icon-well);
}
.m3-card-icon :deep(svg) { width: 36px; height: 36px; }
.m3-card p {
  margin: 0;
  font-size: 14px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}
</style>
