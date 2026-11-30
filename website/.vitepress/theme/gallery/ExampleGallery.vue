<script setup lang="ts">
import { withBase } from 'vitepress';

import { EXAMPLES } from './catalog';
import ExampleStage from './ExampleStage.vue';

/* The examples as a wall of live scenes: every card runs its own world (the budget lets two draw
   at once, one on phones). */
const code = (s: string) => s.replace(/`([^`]+)`/g, '<code>$1</code>');
</script>

<template>
  <div class="wm-gallery">
    <article v-for="(e, i) in EXAMPLES" :key="e.id" class="wm-gallery-item" :class="{ lead: i === 0 }">
      <ClientOnly><ExampleStage :id="e.id" card /></ClientOnly>
      <div class="wm-gallery-text">
        <h2><a :href="withBase(`/examples/${e.id}`)">{{ e.title }}</a></h2>
        <p>{{ e.blurb }}</p>
        <p class="shows" v-html="code(e.shows)" />
      </div>
    </article>
  </div>
</template>

<style scoped>
.wm-gallery {
  display: grid;
  gap: 22px;
  margin: 24px 0;
  grid-template-columns: 1fr;
}
@media (min-width: 720px) {
  .wm-gallery { grid-template-columns: repeat(2, 1fr); }
  .lead { grid-column: 1 / -1; }
  .lead :deep(.wm-stage) { aspect-ratio: 21 / 9; }
}
.wm-gallery-item { display: flex; flex-direction: column; gap: 12px; }
.wm-gallery-text h2 {
  margin: 0 0 4px;
  padding: 0;
  border: 0;
  font-size: 19px;
  line-height: 1.3;
}
.wm-gallery-text h2 a { text-decoration: none; }
.wm-gallery-text p { margin: 0 0 4px; font-size: 14px; line-height: 1.55; color: var(--vp-c-text-2); }
.wm-gallery-text .shows { font-size: 13px; color: var(--vp-c-text-3); }
</style>
